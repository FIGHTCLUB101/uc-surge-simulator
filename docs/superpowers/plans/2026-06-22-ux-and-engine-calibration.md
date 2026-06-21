# UX Simplification + Engine Calibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every "modeled" engine parameter with real-data-sourced values and an honest elasticity model, then make the simulator self-explanatory for a cold visitor via relabeled controls, a metric hierarchy, an experiment prompt strip, and a Policy Verdict panel.

**Architecture:** Two independent phases — engine calibration first (pure JS, fully testable), then UI layer (HTML/CSS/app.js, verified in browser). No new dependencies. Engine algorithm (tick loop, matching, relocation decision logic) is untouched; only constants, curves, and the request-abandonment step change.

**Tech Stack:** Vanilla ES modules, Node built-in test runner (`node --test`), no bundler, no framework.

## Global Constraints

- Run all tests with: `npm test` (runs `node --test "scripts/sim/__tests__/*.test.js"`)
- No new npm dependencies
- All new curves labeled with: `// Illustrative elasticity — not measured data. See spec §X.X`
- Engine algorithm files: only constants and the two new steps (`customerAbandon`, demand suppression multiplier) change — no changes to matching/relocation logic
- UI files: follow existing CSS variable names from `:root` — no new color variables
- `surgeCap` default changes from 3.0 → 2.0; update any test that asserts the old default

---

## Phase 1 — Engine Calibration

### Task 1: Policy defaults + lerpCurve + acceptance curve

**Files:**
- Modify: `scripts/sim/policy.js`
- Modify: `scripts/sim/engine.js`
- Modify: `scripts/sim/__tests__/policy.test.js`
- Modify: `scripts/sim/__tests__/engine.test.js`

**Interfaces:**
- Produces: `lerpCurve(curve, x)` — exported from `engine.js` for use in Tasks 2
- Produces: updated `createPolicy()` defaults (no `acceptBaseProb`, no `acceptSurgeBonus`)

- [ ] **Step 1: Update `policy.js` defaults and remove linear acceptance params**

Replace the entire `createPolicy` function body:

```js
export function createPolicy(overrides = {}) {
  return {
    surgeCap: 2.0,              // was 3.0; real-data sweet spot (spec §2)
    thresholdScale: 1.0,
    flatPricing: false,
    relocationStrength: 0.5,
    relocationThreshold: 1.8,
    relocationCostRate: 0.036,  // was 0.05; gives ≈₹40 cost at blended basePrice (spec §5.3)
    maxOffersPerRequest: 3,
    maxWaitTicks: 90,           // was 3; UC jobs cancel after ~90 sim-minutes (spec §5.7)
    spawnRate: 1.6,
    serviceDurationTicks: 4,
    basePrice: 750,             // was 599; blended avg UC Bangalore price (spec §5.2)
    payoutRate: 0.78,           // was 0.7; UC partners keep 75-80% (spec §5.1)
    ...overrides
  };
}
```

`acceptBaseProb` and `acceptSurgeBonus` are deleted — acceptance is now governed by `ACCEPTANCE_CURVE` in `engine.js`.

- [ ] **Step 2: Add curve constants and `lerpCurve` to `engine.js`**

Add these lines immediately after the existing `import` statements at the top of `engine.js`:

```js
// Illustrative elasticity curves — not sourced from measured data. See spec §5.4, §5.5, §5.8.
const ACCEPTANCE_CURVE = [
  [1.0, 0.55], [1.2, 0.62], [1.5, 0.70],
  [1.8, 0.78], [2.2, 0.88], [3.0, 0.92]
];

export function lerpCurve(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  if (x >= curve[curve.length - 1][0]) return curve[curve.length - 1][1];
  for (let i = 0; i < curve.length - 1; i++) {
    const [x0, y0] = curve[i];
    const [x1, y1] = curve[i + 1];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return curve[curve.length - 1][1];
}
```

- [ ] **Step 3: Replace linear acceptance formula in `matchAndOffer`**

In `engine.js`, find this line inside `matchAndOffer` (currently line 90):
```js
const acceptProb = Math.min(0.97, policy.acceptBaseProb + policy.acceptSurgeBonus * (surge - 1));
```
Replace it with:
```js
const acceptProb = lerpCurve(ACCEPTANCE_CURVE, surge);
```

- [ ] **Step 4: Update `policy.test.js` for new defaults**

Change the `createPolicy returns sensible defaults` test:
```js
test('createPolicy returns sensible defaults', () => {
  const p = createPolicy();
  assert.equal(p.surgeCap, 2.0);        // was 3.0
  assert.equal(p.flatPricing, false);
  assert.equal(p.maxOffersPerRequest, 3);
});
```

- [ ] **Step 5: Update `engine.test.js` — four tests that used the old linear acceptance params**

**Test A** — `matchAndOffer offers a queued request and locks the price`:
Replace `createPolicy({ acceptBaseProb: 1, acceptSurgeBonus: 0 })` with `createPolicy()`.
Replace `const rng = createRng(1)` with `const rng = () => 0.0;` (0.0 < 0.55 at 1.0x → always accepts).

**Test B** — `matchAndOffer re-offers to a second partner in the same tick after a rejection`:
Replace `createPolicy({ acceptBaseProb: 0.5, acceptSurgeBonus: 0, maxOffersPerRequest: 3 })` with `createPolicy({ maxOffersPerRequest: 3 })`.
The existing rng (`callCount === 1 ? 0.99 : 0.0`) still works: at 1.0x, `ACCEPTANCE_CURVE` gives 0.55; rng()=0.99 > 0.55 → reject, rng()=0.0 < 0.55 → accept. No other changes needed.

**Test C** — `matchAndOffer expires-by-attempts is left to expireStale`:
Replace `createPolicy({ acceptBaseProb: 0, acceptSurgeBonus: 0, maxOffersPerRequest: 2 })` with `createPolicy({ maxOffersPerRequest: 2 })`.
`rng = () => 0.99` at 1.0x gives 0.99 > 0.55 → reject every time. No other changes needed.

**Test D** — `completeJobs fulfills an accepted request once its partner reaches busyUntilTick`:
Change `lockedPrice: 700` to `lockedPrice: 750` and update the expected event:
```js
requests: [{ id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'accepted',
             offeredToPartnerId: partnerId, lockedPrice: 750, attempts: 1 }]
...
assert.deepEqual(events, [{ type: 'fulfilled', zoneIdx: 0, price: 750, surge: 1.0 }]);
```
(`surge = lockedPrice / policy.basePrice = 750 / 750 = 1.0`)

**Test E** — `a lower surgeCap produces lower cumulative GMV than a higher cap`:
Remove `acceptBaseProb: 1, acceptSurgeBonus: 0` from both `createPolicy` calls. Update the comparison to 1.2x vs 2.0x (2.0x is the sweet spot; should still produce more GMV than 1.2x after the curve changes):
```js
test('the sweet-spot surgeCap (2.0x) produces higher GMV than a too-low cap (1.2x)', () => {
  resetEntityIds();
  const runFor = (surgeCap, ticks) => {
    let state = createInitialState(ZONES, [3, 3]);
    const policy = createPolicy({ surgeCap });
    const rng = createRng(123);
    let gmv = 0;
    for (let i = 0; i < ticks; i++) {
      const result = tick(state, policy, 'all', null, rng, rng, null);
      state = result.state;
      gmv += result.events.filter(e => e.type === 'fulfilled').reduce((s, e) => s + e.price, 0);
    }
    return gmv;
  };
  const sweetSpotGmv = runFor(2.0, 30);
  const tooLowGmv = runFor(1.2, 30);
  assert.ok(sweetSpotGmv >= tooLowGmv, `sweet spot GMV ${sweetSpotGmv} should exceed too-low cap GMV ${tooLowGmv}`);
});
```

- [ ] **Step 6: Run tests and confirm they pass**

```
npm test
```

Expected: all tests pass. If any fail, check that the `lerpCurve` export is visible and that the acceptance formula line was replaced exactly.

- [ ] **Step 7: Commit**

```
git add scripts/sim/engine.js scripts/sim/policy.js scripts/sim/__tests__/engine.test.js scripts/sim/__tests__/policy.test.js
git commit -m "feat(engine): replace linear acceptance model with lerpCurve + calibrated defaults"
```

---

### Task 2: Demand suppression + WTP abandonment + metrics update

**Files:**
- Modify: `scripts/sim/engine.js`
- Modify: `scripts/sim/metrics.js`
- Modify: `scripts/sim/__tests__/engine.test.js`
- Modify: `scripts/sim/__tests__/metrics.test.js`

**Interfaces:**
- Consumes: `lerpCurve` from Task 1 (already in `engine.js`)
- Produces: `customerAbandon(state, policy, rng)` exported from `engine.js`
- Produces: `'abandoned'` event type `{ type, zoneIdx, price, surge }` — handled in `metrics.js`

- [ ] **Step 1: Add WTP and demand suppression curves to `engine.js`**

Add these two constant arrays directly below `ACCEPTANCE_CURVE` (after the line `[3.0, 0.92]`):

```js
const WTP_CURVE = [
  [1.0, 0.86], [1.2, 0.78], [1.5, 0.68],
  [1.8, 0.57], [2.0, 0.48], [2.5, 0.34], [3.0, 0.22]
];

const DEMAND_SUPPRESSION_CURVE = [
  [1.0, 1.00], [1.2, 0.97], [1.5, 0.92],
  [1.8, 0.85], [2.0, 0.78], [2.5, 0.65], [3.0, 0.50]
];
```

- [ ] **Step 2: Apply demand suppression inside `spawnRequests`**

In `spawnRequests`, find:
```js
const count = Math.round(demand * policy.spawnRate);
```
Replace with:
```js
const surge = zoneSurge(state, zi, policy);
const suppression = lerpCurve(DEMAND_SUPPRESSION_CURVE, surge);
const count = Math.round(demand * policy.spawnRate * suppression);
```

This uses the zone's surge from the *previous* tick's state (before new demand is added), which is correct — the suppression decision is made based on visible current price, not the demand that's about to spawn.

- [ ] **Step 3: Add `customerAbandon` function to `engine.js`**

Add this new exported function after `spawnRequests` and before `expireStale`:

```js
export function customerAbandon(state, policy, rng) {
  const events = [];
  const requests = state.requests.map(r => {
    if (r.status !== 'queued') return r;
    const surge = zoneSurge(state, r.zoneIdx, policy);
    if (rng() > lerpCurve(WTP_CURVE, surge)) {
      const price = r.lockedPrice ?? policy.basePrice * surge;
      events.push({ type: 'abandoned', zoneIdx: r.zoneIdx, price, surge });
      return { ...r, status: 'abandoned' };
    }
    return r;
  });
  return { state: { ...state, requests }, events };
}
```

- [ ] **Step 4: Wire `customerAbandon` into the `tick` pipeline**

In `tick`, find:
```js
step = spawnRequests(s, policy, svcKey, activeEventKey, demandRng, demandOverride);
s = step.state; events = events.concat(step.events);

step = expireStale(s, policy);
```
Replace with:
```js
step = spawnRequests(s, policy, svcKey, activeEventKey, demandRng, demandOverride);
s = step.state; events = events.concat(step.events);

step = customerAbandon(s, policy, decisionRng);
s = step.state; events = events.concat(step.events);

step = expireStale(s, policy);
```

- [ ] **Step 5: Update `metrics.js` to include `abandoned` in liquidity, conversion, and revenueLoss**

In `computeMetrics`, after the `const relocated = ...` line, add:
```js
const abandoned = events.filter(e => e.type === 'abandoned');
```

Replace the `liquidity` computation:
```js
const liquidity = (fulfilled.length + expired.length + abandoned.length) === 0
  ? 1
  : fulfilled.length / (fulfilled.length + expired.length + abandoned.length);
```

Replace the `conversion` computation:
```js
const surgeAbandoned = abandoned.filter(e => e.surge > 1.5).length;
const conversion = (surgeFulfilled + surgeExpired + surgeAbandoned) === 0
  ? null
  : surgeFulfilled / (surgeFulfilled + surgeExpired + surgeAbandoned);
```

Replace the `revenueLoss` computation:
```js
const revenueLoss = expired.reduce((sum, e) => sum + e.price, 0)
                  + abandoned.reduce((sum, e) => sum + e.price, 0);
```

- [ ] **Step 6: Write new engine tests for the two demand-side mechanisms**

Add to `engine.test.js`:

```js
import { customerAbandon } from '../engine.js';

test('spawnRequests generates fewer requests in a high-surge zone than a flat-pricing zone', () => {
  resetEntityIds();
  const ZONES2 = [{ name: 'A', pop: 1, income: 1 }];
  const highSurgeState = createInitialState(ZONES2, [0]); // 0 partners → demand/supply ratio → high surge
  const highSurgeState2 = { ...highSurgeState, zones: [{ ...highSurgeState.zones[0], demand: 1 }] };
  const flatPolicy = createPolicy({ flatPricing: true, spawnRate: 10 });
  const surgePolicy = createPolicy({ flatPricing: false, spawnRate: 10 });
  const rng = createRng(42);
  const { state: flatNext } = spawnRequests(highSurgeState2, flatPolicy, 'all', null, rng, null);
  const rng2 = createRng(42);
  const { state: surgeNext } = spawnRequests(highSurgeState2, surgePolicy, 'all', null, rng2, null);
  // Flat pricing: suppression = 1.0 (no surge). Surge pricing: suppression < 1.0 when demand high.
  // With 0 partners and high demand, surge lane generates fewer requests.
  assert.ok(flatNext.requests.length >= surgeNext.requests.length);
});

test('customerAbandon removes queued requests whose WTP rng check fails', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [0, 0]); // no partners, demand=0
  const policy = createPolicy();
  const stateWithReqs = {
    ...state,
    requests: [
      { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
    ]
  };
  // rng always returns 0.99 → 0.99 > WTP_CURVE[1.0x]=0.86 → customer abandons
  const { state: next, events } = customerAbandon(stateWithReqs, policy, () => 0.99);
  assert.equal(next.requests[0].status, 'abandoned');
  assert.equal(events[0].type, 'abandoned');
  assert.ok(events[0].price > 0);
});

test('customerAbandon keeps queued requests when rng is below WTP threshold', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [0, 0]);
  const policy = createPolicy();
  const stateWithReqs = {
    ...state,
    requests: [
      { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
    ]
  };
  // rng always returns 0.0 → 0.0 < WTP_CURVE[1.0x]=0.86 → customer stays
  const { state: next, events } = customerAbandon(stateWithReqs, policy, () => 0.0);
  assert.equal(next.requests[0].status, 'queued');
  assert.equal(events.length, 0);
});

test('customerAbandon does not touch non-queued requests', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [0, 0]);
  const policy = createPolicy();
  const stateWithReqs = {
    ...state,
    requests: [
      { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'accepted', offeredToPartnerId: null, lockedPrice: 750, attempts: 1 },
      { id: 'r1', zoneIdx: 0, createdAtTick: 0, status: 'fulfilled', offeredToPartnerId: null, lockedPrice: 750, attempts: 1 }
    ]
  };
  const { state: next, events } = customerAbandon(stateWithReqs, policy, () => 0.99);
  assert.equal(next.requests[0].status, 'accepted');   // untouched
  assert.equal(next.requests[1].status, 'fulfilled');  // untouched
  assert.equal(events.length, 0);
});
```

- [ ] **Step 7: Write new metrics tests for `abandoned` event handling**

Add to `metrics.test.js`:

```js
test('liquidity counts abandoned requests as unfulfilled (denominator includes abandoned)', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 750, surge: 1.0 },
    { type: 'abandoned', zoneIdx: 0, price: 750, surge: 2.0 },
    { type: 'expired',   zoneIdx: 0, price: 750, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.liquidity, 1 / 3);
});

test('conversion denominator includes surge-zone abandoned requests', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'abandoned', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'expired',   zoneIdx: 0, price: 900, surge: 1.8 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.conversion, 1 / 3);
});

test('revenueLoss includes abandoned request prices', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'expired',   zoneIdx: 0, price: 750, surge: 1.0 },
    { type: 'abandoned', zoneIdx: 0, price: 900, surge: 2.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.revenueLoss, 1650);
});
```

- [ ] **Step 8: Run tests and confirm they all pass**

```
npm test
```

Expected: all tests pass. If `customerAbandon` tests fail, check the import at the top of `engine.test.js` — the function must be exported.

- [ ] **Step 9: Commit**

```
git add scripts/sim/engine.js scripts/sim/metrics.js scripts/sim/__tests__/engine.test.js scripts/sim/__tests__/metrics.test.js
git commit -m "feat(engine): add demand suppression + WTP customer abandonment with metrics support"
```

---

### Task 3: Update service demand profiles

**Files:**
- Modify: `scripts/sim/zones-data.js`

**Interfaces:**
- Produces: updated `SVC_PROFILES` export — same shape, new values calibrated from India home services seasonal research (spec §5.6)

- [ ] **Step 1: Replace `SVC_PROFILES` in `zones-data.js`**

Find and replace the entire `SVC_PROFILES` block:

```js
export const SVC_PROFILES = {
  // Hourly demand multipliers (index 0 = midnight, index 13 = 1pm, etc.)
  // Calibrated from: WebFX seasonal home services data, India AC energy study (NCBI 2022),
  // India home services market behavior (HDFC Tru 2024). See spec §5.6.
  all:       [0.30,0.20,0.20,0.20,0.30,0.40,0.60,0.90,1.20,1.40,1.40,1.40,1.40,1.30,1.20,1.10,1.20,1.20,1.10,1.00,0.80,0.60,0.40,0.30],
  ac:        [0.30,0.20,0.20,0.20,0.30,0.40,0.60,0.80,1.00,1.20,1.40,1.60,1.80,1.90,1.80,1.50,1.60,1.50,1.20,1.00,0.80,0.60,0.40,0.30],
  plumbing:  [0.30,0.20,0.20,0.20,0.30,0.50,0.70,1.00,1.30,1.40,1.20,1.00,1.00,0.90,0.90,1.00,1.10,1.30,1.40,1.20,1.00,0.70,0.50,0.30],
  cleaning:  [0.20,0.10,0.10,0.10,0.20,0.30,0.60,1.00,1.50,1.80,1.80,1.60,1.20,1.00,0.90,0.80,0.70,0.60,0.50,0.40,0.30,0.20,0.20,0.10],
  electrical:[0.30,0.20,0.20,0.20,0.30,0.40,0.60,0.80,0.90,1.00,1.00,1.00,1.00,1.00,1.10,1.20,1.40,1.50,1.40,1.20,1.00,0.70,0.50,0.30]
};
```

- [ ] **Step 2: Run tests to confirm no structural breakage**

```
npm test
```

Expected: all tests pass. The tests don't assert specific demand-index values, only structure and range.

- [ ] **Step 3: Commit**

```
git add scripts/sim/zones-data.js
git commit -m "feat(engine): replace SVC_PROFILES with India home services calibrated demand curves"
```

---

## Phase 2 — UI

### Task 4: Metric hierarchy — spotlight cards + secondary toggle

**Files:**
- Modify: `index.html`

**Interfaces:**
- Produces: DOM structure with `#ctrl-spotlight`, `#treat-spotlight`, `#ctrl-secondary`, `#treat-secondary` wrappers and a `.sec-toggle` button per lane. Existing metric element IDs (`ctrl-m-liq`, `ctrl-m-gmv`, etc.) are preserved inside the new wrappers.

- [ ] **Step 1: Add spotlight + secondary CSS to the `<style>` block in `index.html`**

Add after the `.mcard` rule (around line 155):

```css
.spotlight-section { margin-bottom: 10px; }
.spotlight-card {
  background: var(--surface2); border-radius: var(--radius);
  padding: 12px 14px; border: 1px solid var(--border);
  margin-bottom: 6px;
}
.spotlight-card .ml { font-size: 10px; color: var(--text2); margin-bottom: 4px; }
.spotlight-card .mv { font-size: 26px; font-weight: 600; font-family: 'DM Mono', monospace; color: var(--text); }
@keyframes pulse-glow {
  0%   { box-shadow: 0 0 0 0 rgba(0,200,150,0); }
  30%  { box-shadow: 0 0 0 6px rgba(0,200,150,0.25); transform: scale(1.02); }
  100% { box-shadow: 0 0 0 0 rgba(0,200,150,0); transform: scale(1); }
}
.spotlight-card.pulse { animation: pulse-glow 0.4s ease-out; }

.sec-toggle {
  font-size: 11px; color: var(--text2); background: none;
  border: none; cursor: pointer; padding: 4px 0; margin-bottom: 6px;
  display: flex; align-items: center; gap: 4px; font-family: 'DM Sans', sans-serif;
}
.sec-toggle:hover { color: var(--text); }
.sec-toggle .chevron { display: inline-block; transition: transform 0.15s ease; }
.sec-toggle.open .chevron { transform: rotate(180deg); }
.secondary-section { display: none; }
.secondary-section.open { display: block; }
```

- [ ] **Step 2: Restructure Control lane metrics HTML**

In the Control lane panel, replace the existing `<div class="sec-label">Market metrics</div>` and all 8 `.mcard` divs with:

```html
<div class="sec-label">Market metrics</div>

<div class="spotlight-section">
  <div class="spotlight-card mcard" id="ctrl-spot-liq">
    <div class="ml">Fulfillment rate — % of requests matched</div>
    <div class="mv" id="ctrl-m-liq">—</div>
  </div>
  <div class="spotlight-card mcard" id="ctrl-spot-gmv">
    <div class="ml">Revenue (5 min)</div>
    <div class="mv" id="ctrl-m-gmv">—</div>
  </div>
  <div class="spotlight-card mcard" id="ctrl-spot-earn">
    <div class="ml">Partner earnings (5 min)</div>
    <div class="mv" id="ctrl-m-earn">—</div>
  </div>
</div>

<button class="sec-toggle" id="ctrl-sec-toggle">
  <span class="chevron">▾</span> More metrics
</button>
<div class="secondary-section" id="ctrl-secondary">
  <div class="mcard"><div class="ml">Customer conversion in surge zones</div><div class="mv" id="ctrl-m-conv">—</div></div>
  <div class="mcard"><div class="ml">Partner acceptance in surge zones</div><div class="mv" id="ctrl-m-acc">—</div></div>
  <div class="mcard"><div class="ml">Offers per booking</div><div class="mv" id="ctrl-m-otb">—</div></div>
  <div class="mcard"><div class="ml">Partner utilization</div><div class="mv" id="ctrl-m-util">—</div></div>
  <div class="mcard"><div class="ml">Lost revenue (unfulfilled)</div><div class="mv" id="ctrl-m-loss">—</div></div>
</div>
```

- [ ] **Step 3: Restructure Treatment lane metrics HTML**

Apply the same pattern to the Treatment lane panel. Replace the existing `<div class="sec-label">Market metrics</div>` and all 8 `.mcard` divs with:

```html
<div class="sec-label">Market metrics</div>

<div class="spotlight-section">
  <div class="spotlight-card mcard" id="treat-spot-liq">
    <div class="ml">Fulfillment rate — % of requests matched</div>
    <div class="mv" id="treat-m-liq">—</div>
  </div>
  <div class="spotlight-card mcard" id="treat-spot-gmv">
    <div class="ml">Revenue (5 min)</div>
    <div class="mv" id="treat-m-gmv">—</div>
  </div>
  <div class="spotlight-card mcard" id="treat-spot-earn">
    <div class="ml">Partner earnings (5 min)</div>
    <div class="mv" id="treat-m-earn">—</div>
  </div>
</div>

<button class="sec-toggle" id="treat-sec-toggle">
  <span class="chevron">▾</span> More metrics
</button>
<div class="secondary-section" id="treat-secondary">
  <div class="mcard"><div class="ml">Customer conversion in surge zones</div><div class="mv" id="treat-m-conv">—</div></div>
  <div class="mcard"><div class="ml">Partner acceptance in surge zones</div><div class="mv" id="treat-m-acc">—</div></div>
  <div class="mcard"><div class="ml">Offers per booking</div><div class="mv" id="treat-m-otb">—</div></div>
  <div class="mcard"><div class="ml">Partner utilization</div><div class="mv" id="treat-m-util">—</div></div>
  <div class="mcard"><div class="ml">Lost revenue (unfulfilled)</div><div class="mv" id="treat-m-loss">—</div></div>
</div>
```

- [ ] **Step 4: Commit**

```
git add index.html
git commit -m "feat(ui): add spotlight metric cards and collapsible secondary section"
```

---

### Task 5: Relabeling + legend + prompt strip HTML + CSS

**Files:**
- Modify: `index.html`

**Interfaces:**
- Produces: `#p1`, `#p2`, `#p3` prompt chip buttons; `#pReset` reset link; `.zone-legend` rows (2 — one per lane); relabeled policy controls with `#ctrl-cap-val`, `#treat-cap-val`, `#ctrl-reloc-val`, `#treat-reloc-val` live-value spans; muting CSS class `.muted` on `.policy-row`

- [ ] **Step 1: Add control muting + legend + prompt strip CSS**

Add after the `.modeled-tag` rule in the `<style>` block:

```css
.policy-row.muted { opacity: 0.35; pointer-events: none; }
.muted-note { font-size: 10px; color: var(--text3); padding: 3px 0 0; display: none; }
.muted-note.visible { display: block; }

.zone-legend {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  margin-bottom: 10px;
}
.leg-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.leg-lbl { font-size: 10px; color: var(--text2); margin-right: 8px;
           font-family: 'DM Mono', monospace; }

.prompt-strip {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  margin-bottom: 14px; padding: 8px 0;
}
.prompt-label { font-size: 11px; color: var(--text3); min-width: 28px; }
.prompt-chip {
  font-family: 'DM Sans', sans-serif; font-size: 12px;
  padding: 6px 13px; border-radius: var(--radius-sm);
  cursor: pointer; border: 1px solid var(--border2);
  background: var(--surface2); color: var(--text);
  transition: background 0.15s; text-align: left;
}
.prompt-chip:hover { background: rgba(255,255,255,0.05); }
.prompt-chip.running { border-left: 2px solid var(--accent); }
.prompt-chip:disabled { opacity: 0.5; cursor: not-allowed; }
.prompt-reset {
  font-size: 11px; color: var(--text2); background: none;
  border: none; cursor: pointer; padding: 4px 8px;
}
.prompt-reset:hover { color: var(--text); }
.policy-val { font-family: 'DM Mono', monospace; color: var(--accent); margin-left: 4px; }
```

- [ ] **Step 2: Add the prompt strip between `.controls` and `.svc-row`**

Find the line `<div class="svc-row">` and add before it:

```html
<div class="prompt-strip">
  <span class="prompt-label">Try:</span>
  <button class="prompt-chip" id="p1">→ Trigger a heatwave · Watch fulfillment rate drop</button>
  <button class="prompt-chip" id="p2">→ Push surge to 2.0x · See when customers stop converting</button>
  <button class="prompt-chip" id="p3" id="p3">→ Run 30 seconds · Snapshot to compare GMV vs fulfillment</button>
  <button class="prompt-reset" id="pReset" hidden>Reset</button>
</div>
```

- [ ] **Step 3: Relabel Control lane policy controls and add live-value spans**

Replace the Control lane `<div class="policy-panel">` contents:

```html
<div class="policy-panel">
  <div class="policy-row">
    <span>Flat pricing (no surge)</span>
    <input type="checkbox" id="ctrl-flatPricing" checked>
  </div>
  <div class="policy-row" id="ctrl-row-cap">
    <span>Max surge <span class="policy-val" id="ctrl-cap-val">2.0x</span></span>
    <input type="range" id="ctrl-surgeCap" min="1.5" max="3.0" step="0.1" value="2.0">
  </div>
  <div class="policy-row" id="ctrl-row-thresh">
    <span>How easily surge triggers</span>
    <input type="range" id="ctrl-thresholdScale" min="0.7" max="1.3" step="0.05" value="1.0">
  </div>
  <div class="policy-row" id="ctrl-row-reloc">
    <span>How fast partners relocate <span class="policy-val" id="ctrl-reloc-val">0.5</span></span>
    <input type="range" id="ctrl-relocationStrength" min="0" max="1" step="0.05" value="0.5">
  </div>
  <div class="muted-note" id="ctrl-muted-note">Surge controls inactive — flat pricing is on.</div>
</div>
```

- [ ] **Step 4: Relabel Treatment lane policy controls and add live-value spans**

Replace the Treatment lane `<div class="policy-panel">` contents:

```html
<div class="policy-panel">
  <div class="policy-row">
    <span>Flat pricing (no surge)</span>
    <input type="checkbox" id="treat-flatPricing">
  </div>
  <div class="policy-row" id="treat-row-cap">
    <span>Max surge <span class="policy-val" id="treat-cap-val">2.0x</span></span>
    <input type="range" id="treat-surgeCap" min="1.5" max="3.0" step="0.1" value="2.0">
  </div>
  <div class="policy-row" id="treat-row-thresh">
    <span>How easily surge triggers</span>
    <input type="range" id="treat-thresholdScale" min="0.7" max="1.3" step="0.05" value="1.0">
  </div>
  <div class="policy-row" id="treat-row-reloc">
    <span>How fast partners relocate <span class="policy-val" id="treat-reloc-val">0.5</span></span>
    <input type="range" id="treat-relocationStrength" min="0" max="1" step="0.05" value="0.5">
  </div>
  <div class="muted-note" id="treat-muted-note">Surge controls inactive — flat pricing is on.</div>
</div>
```

- [ ] **Step 5: Add zone legend above each lane's zone grid**

In the Control lane panel, find `<div class="zone-grid" id="ctrl-cityGrid"></div>` and add before it:

```html
<div class="zone-legend">
  <span class="leg-dot" style="background:#4dd4a8"></span><span class="leg-lbl">1.0x</span>
  <span class="leg-dot" style="background:#2d9e7a"></span><span class="leg-lbl">1.2x</span>
  <span class="leg-dot" style="background:#ffb300"></span><span class="leg-lbl">1.5x</span>
  <span class="leg-dot" style="background:#ff7043"></span><span class="leg-lbl">2.0x</span>
  <span class="leg-dot" style="background:#ff5252"></span><span class="leg-lbl">3.0x</span>
</div>
```

Add the same legend before `<div class="zone-grid" id="treat-cityGrid"></div>` in the Treatment lane.

- [ ] **Step 6: Open the simulator in a browser and verify visually**

Open `index.html` in a browser (use a local file server if needed: `npx serve .`).

Check:
- Controls show new labels ("Max surge 2.0x", "How easily surge triggers", etc.)
- Zone legend appears above each grid with 5 colored dots
- "Try:" prompt strip appears between the controls bar and service tabs
- Spotlight metrics are visibly larger than secondary metrics
- "More metrics ▾" toggle is visible

- [ ] **Step 7: Commit**

```
git add index.html
git commit -m "feat(ui): add relabeling, zone legend, prompt strip, and muted-control CSS"
```

---

### Task 6: app.js wiring — slider values, muting, and secondary toggle

**Files:**
- Modify: `ui/app.js`

**Interfaces:**
- Consumes: `#ctrl-cap-val`, `#treat-cap-val`, `#ctrl-reloc-val`, `#treat-reloc-val` live-value spans (from Task 5)
- Consumes: `#ctrl-row-cap`, `#ctrl-row-thresh`, `#ctrl-row-reloc`, `.muted-note` (from Task 5)
- Consumes: `#ctrl-sec-toggle`, `#ctrl-secondary`, `#treat-sec-toggle`, `#treat-secondary` (from Task 4)

- [ ] **Step 1: Update `bindPolicyControls` in `ui/app.js`**

Replace the existing `bindPolicyControls` function entirely:

```js
function bindPolicyControls(prefix, lane) {
  const capSlider = document.getElementById(prefix + 'surgeCap');
  const capVal = document.getElementById(prefix + 'cap-val');
  capSlider.addEventListener('input', e => {
    const v = +e.target.value;
    lane.policy = { ...lane.policy, surgeCap: v };
    capVal.textContent = v.toFixed(1) + 'x';
  });

  document.getElementById(prefix + 'thresholdScale').addEventListener('input', e => {
    lane.policy = { ...lane.policy, thresholdScale: +e.target.value };
  });

  const relocSlider = document.getElementById(prefix + 'relocationStrength');
  const relocVal = document.getElementById(prefix + 'reloc-val');
  relocSlider.addEventListener('input', e => {
    const v = +e.target.value;
    lane.policy = { ...lane.policy, relocationStrength: v };
    relocVal.textContent = v.toFixed(2);
  });

  const flatCb = document.getElementById(prefix + 'flatPricing');
  const surgeRows = [
    document.getElementById(prefix + 'row-cap'),
    document.getElementById(prefix + 'row-thresh'),
    document.getElementById(prefix + 'row-reloc')
  ];
  const mutedNote = document.getElementById(prefix + 'muted-note');

  function applyMuting(flat) {
    surgeRows.forEach(r => r.classList.toggle('muted', flat));
    mutedNote.classList.toggle('visible', flat);
  }

  flatCb.addEventListener('change', e => {
    lane.policy = { ...lane.policy, flatPricing: e.target.checked };
    applyMuting(e.target.checked);
  });

  // Apply initial muted state (control lane starts with flatPricing: true)
  applyMuting(flatCb.checked);
}
```

- [ ] **Step 2: Wire the secondary metrics toggle for both lanes**

Add after the `bindPolicyControls` calls at the bottom of `ui/app.js`:

```js
function bindSecToggle(prefix) {
  const btn = document.getElementById(prefix + 'sec-toggle');
  const section = document.getElementById(prefix + 'secondary');
  btn.addEventListener('click', () => {
    const isOpen = section.classList.toggle('open');
    btn.classList.toggle('open', isOpen);
  });
}
bindSecToggle('ctrl-');
bindSecToggle('treat-');
```

- [ ] **Step 3: Open browser, verify muting and toggle work**

- Check the Control lane: "Max surge", "How easily surge triggers", "How fast partners relocate" rows should be dimmed (opacity 0.35) since flat pricing is checked by default. The note "Surge controls inactive — flat pricing is on." should show.
- Uncheck flat pricing in Control lane: rows should restore to full opacity, note disappears.
- Click "More metrics ▾" in either lane: secondary section expands, chevron flips to ▴. Click again: collapses.

- [ ] **Step 4: Commit**

```
git add ui/app.js
git commit -m "feat(ui): wire slider live-values, control muting, and secondary metrics toggle"
```

---

### Task 7: Experiment prompt handlers

**Files:**
- Modify: `ui/app.js`

**Interfaces:**
- Consumes: `#p1`, `#p2`, `#p3`, `#pReset` (from Task 5)
- Consumes: `#ctrl-spot-liq`, `#treat-spot-liq` spotlight cards (from Task 4) — for pulse animation
- Consumes: `treat-surgeCap` slider and `#treat-cap-val` span (from Task 5)
- Consumes: `snapshotBtn` click handler (from existing `ui/app.js`) — Prompt 3 fires it
- Consumes: `#treat-secondary` and `#treat-sec-toggle` (from Task 4) — Prompt 2 auto-expands

- [ ] **Step 1: Add prompt handler code to `ui/app.js`**

Add the following at the end of `ui/app.js`, before the final `setInterval`:

```js
function pulseElement(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('pulse');
  void el.offsetWidth; // force reflow to restart animation
  el.classList.add('pulse');
}

function showReset() {
  document.getElementById('pReset').hidden = false;
}

function resetPrompts() {
  // Clear heatwave event
  activeEventKey = null;
  document.querySelectorAll('.ebtn[data-event]').forEach(b => b.classList.remove('on'));

  // Reset treatment surge cap to default
  const capSlider = document.getElementById('treat-surgeCap');
  const capVal = document.getElementById('treat-cap-val');
  capSlider.value = '2.0';
  capVal.textContent = '2.0x';
  lanes.treatment.policy = { ...lanes.treatment.policy, surgeCap: 2.0 };

  // Collapse treatment secondary if open
  const sec = document.getElementById('treat-secondary');
  const toggle = document.getElementById('treat-sec-toggle');
  sec.classList.remove('open');
  toggle.classList.remove('open');

  // Reset p3 chip text
  document.getElementById('p3').textContent = '→ Run 30 seconds · Snapshot to compare GMV vs fulfillment';
  document.getElementById('p3').disabled = false;

  document.getElementById('pReset').hidden = true;
}

document.getElementById('p1').addEventListener('click', () => {
  activeEventKey = 'heat';
  document.querySelectorAll('.ebtn[data-event]').forEach(b => b.classList.remove('on'));
  const heatBtn = document.querySelector('.ebtn[data-event="heat"]');
  if (heatBtn) heatBtn.classList.add('on');
  playing = true;
  document.getElementById('ppBtn').textContent = '⏸ Pause';
  pulseElement('ctrl-spot-liq');
  pulseElement('treat-spot-liq');
  showReset();
});

document.getElementById('p2').addEventListener('click', () => {
  const capSlider = document.getElementById('treat-surgeCap');
  const capVal = document.getElementById('treat-cap-val');
  capSlider.value = '2.0';
  capVal.textContent = '2.0x';
  lanes.treatment.policy = { ...lanes.treatment.policy, surgeCap: 2.0 };

  // Auto-expand treatment secondary to reveal conversion metric
  const sec = document.getElementById('treat-secondary');
  const toggle = document.getElementById('treat-sec-toggle');
  sec.classList.add('open');
  toggle.classList.add('open');

  showReset();
});

document.getElementById('p3').addEventListener('click', () => {
  playing = true;
  speed = 2;
  document.getElementById('ppBtn').textContent = '⏸ Pause';
  document.getElementById('speedRange').value = '2';
  document.getElementById('spdLbl').textContent = '2x';

  let remaining = 30;
  const p3 = document.getElementById('p3');
  p3.disabled = true;
  p3.classList.add('running');

  const countdown = setInterval(() => {
    remaining -= 1;
    p3.textContent = `Comparing… ${remaining}s`;
    if (remaining <= 0) {
      clearInterval(countdown);
      document.getElementById('snapshotBtn').click();
      document.getElementById('compareCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      p3.textContent = '→ Run 30 seconds · Snapshot to compare GMV vs fulfillment';
      p3.disabled = false;
      p3.classList.remove('running');
      showReset();
    }
  }, 1000);
});

document.getElementById('pReset').addEventListener('click', resetPrompts);
```

- [ ] **Step 2: Open browser and test each prompt**

- **Prompt 1:** Click "→ Trigger a heatwave". The heatwave event button should light up, simulation plays, and the Fulfillment rate cards briefly pulse (glow animation) in both lanes.
- **Prompt 2:** Click "→ Push surge to 2.0x". The Treatment lane's Max surge slider and value span should update to 2.0x. The secondary section should expand revealing the Customer conversion metric.
- **Prompt 3:** Click "→ Run 30 seconds". Chip shows countdown ("Comparing… 29s…"). After 30s, the compare card fills in and scrolls into view.
- **Reset:** After any prompt, the Reset button appears. Click it — events clear, Treatment surge cap returns to 2.0x, secondary collapses.

- [ ] **Step 3: Commit**

```
git add ui/app.js
git commit -m "feat(ui): add experiment prompt handlers (heatwave, surge sweet-spot, 30s compare)"
```

---

### Task 8: Policy Verdict panel

**Files:**
- Modify: `ui/app.js`
- Modify: `index.html`

**Interfaces:**
- Consumes: `computeMetrics` return shape: `{ liquidity, conversion, partnerAcceptance, gmv, partnerEarnings, distribution }` — the `distribution` object has keys `'1.0x'`, `'1.2x'`, `'1.5x'`, `'1.8x'`, `'2.2x+'`
- Produces: `generateVerdict(ctrl, treat)` — replaces the existing `snapshotBtn` click handler inline output

- [ ] **Step 1: Add verdict CSS to `index.html`**

Add after the `.compare-card` rule in the `<style>` block:

```css
.verdict-header { font-size: 11px; color: var(--text2); text-transform: uppercase;
                  letter-spacing: 0.06em; margin-bottom: 8px; }
.verdict-delta-row { display: flex; justify-content: space-between;
                     padding: 4px 0; border-bottom: 1px solid var(--border); font-size: 12px; }
.verdict-delta-row:last-child { border-bottom: none; }
.vdk { color: var(--text2); }
.vdv { font-weight: 500; font-family: 'DM Mono', monospace; }
.vdv.up { color: var(--accent); }
.vdv.down { color: var(--danger); }
.vdv.warn { color: var(--warn); }
.verdict-rec {
  margin-top: 10px; padding: 10px 12px; border-radius: var(--radius-sm);
  background: rgba(0,200,150,0.07); border: 1px solid rgba(0,200,150,0.18);
  font-size: 12px; color: var(--text); line-height: 1.6;
}
.verdict-details { margin-top: 10px; }
.verdict-details summary {
  font-size: 11px; color: var(--text2); cursor: pointer; list-style: none;
  padding: 4px 0;
}
.verdict-details summary:hover { color: var(--text); }
```

- [ ] **Step 2: Replace the `snapshotBtn` click handler in `ui/app.js`**

Find the existing `document.getElementById('snapshotBtn').addEventListener('click', ...)` block and replace it entirely with:

```js
function pct(a, b) {
  if (b === 0) return 'n/a';
  const delta = ((a - b) / Math.abs(b)) * 100;
  return (delta >= 0 ? '+' : '') + Math.round(delta) + '%';
}
function fmtPct(v) { return v === null ? 'N/A' : Math.round(v * 100) + '%'; }
function fmtRupee(v) { return '₹' + Math.round(v).toLocaleString('en-IN'); }

function surgeExposure(metrics) {
  const d = metrics.distribution;
  const total = Object.values(d).reduce((a, b) => a + b, 0);
  return total === 0 ? 0 : (d['2.2x+'] || 0) / total;
}

function recommendationFor(cGmv, tGmv, cLiq, tLiq, cEarn, tEarn, cExp, tExp) {
  const gmvUp = tGmv > cGmv * 1.10;
  const liqUp = tLiq > cLiq;
  const liqDown = tLiq < cLiq * 0.95;
  const earnUp = tEarn > cEarn;
  const expUp = tExp > cExp * 1.30;
  const noSignal = Math.abs(tGmv - cGmv) / Math.max(cGmv, 1) < 0.05
                && Math.abs(tLiq - cLiq) < 0.05;

  if (noSignal) return 'No significant difference at this setting. Increase scenario intensity or widen the policy gap between lanes to see differentiation.';
  if (gmvUp && liqUp && earnUp && !expUp) return 'Treatment wins cleanly — deploy surge pricing to all high-demand zones.';
  if (gmvUp && liqDown) return 'Revenue up but fulfillment suffers. Deploy to high-income zones only; add a customer-facing price timer to preserve conversion intent.';
  if (expUp && !liqUp) return 'Surge cap too aggressive — customer trust at risk. Reduce max multiplier to 1.8x and re-test.';
  return 'Mixed results — Treatment improves revenue but watch fulfillment. Start deployment at 1.5x cap and step up gradually.';
}

function deltaClass(pctStr) {
  if (pctStr === 'n/a') return '';
  const n = parseInt(pctStr);
  return n > 0 ? 'up' : n < 0 ? 'down' : '';
}

function generateVerdict(c, t) {
  const cExp = surgeExposure(c);
  const tExp = surgeExposure(t);
  const gmvD = pct(t.gmv, c.gmv);
  const liqD = pct(t.liquidity, c.liquidity);
  const earnD = pct(t.partnerEarnings, c.partnerEarnings);
  const expD  = pct(tExp, cExp);
  const rec = recommendationFor(c.gmv, t.gmv, c.liquidity, t.liquidity, c.partnerEarnings, t.partnerEarnings, cExp, tExp);

  return `
    <div class="verdict-header">Policy Verdict — Treatment vs Control</div>
    <div class="verdict-delta-row"><span class="vdk">GMV</span><span class="vdv ${deltaClass(gmvD)}">${gmvD}</span></div>
    <div class="verdict-delta-row"><span class="vdk">Fulfillment rate</span><span class="vdv ${deltaClass(liqD)}">${liqD}</span></div>
    <div class="verdict-delta-row"><span class="vdk">Partner earnings</span><span class="vdv ${deltaClass(earnD)}">${earnD}</span></div>
    <div class="verdict-delta-row"><span class="vdk">Surge exposure (>2.2x)</span><span class="vdv ${deltaClass(expD)} ${parseInt(expD) > 30 ? 'warn' : ''}">${expD}</span></div>
    <div class="verdict-rec">${rec}</div>
    <details class="verdict-details">
      <summary>Raw metrics ▾</summary>
      <div class="drow"><span class="dk">GMV</span><span class="dv">Control ${fmtRupee(c.gmv)} · Treatment ${fmtRupee(t.gmv)}</span></div>
      <div class="drow"><span class="dk">Fulfillment</span><span class="dv">${fmtPct(c.liquidity)} · ${fmtPct(t.liquidity)}</span></div>
      <div class="drow"><span class="dk">Conversion (surge zones)</span><span class="dv">${fmtPct(c.conversion)} · ${fmtPct(t.conversion)}</span></div>
      <div class="drow"><span class="dk">Partner acceptance</span><span class="dv">${fmtPct(c.partnerAcceptance)} · ${fmtPct(t.partnerAcceptance)}</span></div>
      <div class="drow"><span class="dk">Partner earnings</span><span class="dv">${fmtRupee(c.partnerEarnings)} · ${fmtRupee(t.partnerEarnings)}</span></div>
    </details>
  `;
}

document.getElementById('snapshotBtn').addEventListener('click', () => {
  const c = computeMetrics(lanes.control.metrics, lanes.control.policy);
  const t = computeMetrics(lanes.treatment.metrics, lanes.treatment.policy);
  document.getElementById('compareCard').innerHTML = generateVerdict(c, t);
});
```

- [ ] **Step 3: Open browser and test the Policy Verdict**

- Let the simulation run for ~30 seconds (or use Prompt 3)
- Click "Snapshot & Compare"
- Verify: The compare card shows "Policy Verdict — Treatment vs Control" header, 4 delta rows with coloured values (green up, red down), a one-line recommendation in a tinted box, and a "Raw metrics ▾" collapsible section with the full numbers
- Change Treatment surge cap to 2.5x, run again, snapshot again — verify the recommendation changes

- [ ] **Step 4: Commit**

```
git add ui/app.js index.html
git commit -m "feat(ui): add Policy Verdict panel with rule-based recommendation replacing raw compare output"
```

---

## Self-Review Checklist

**Spec coverage:**
- §3.1 Relabeling → Task 5 step 3-4 ✓
- §3.2 Control lane muting → Task 6 step 1 ✓
- §3.3 Metric hierarchy (spotlight + toggle) → Task 4 steps 2-3 ✓
- §3.4 Zone grid legend → Task 5 step 5 ✓
- §4 Experiment prompts (3 chips + reset) → Task 5 step 2 + Task 7 ✓
- §5.1 Partner payout rate 0.78 → Task 1 step 1 ✓
- §5.2 Base prices (blended 750) → Task 1 step 1 ✓
- §5.3 Relocation cost ≈ ₹40 → Task 1 step 1 ✓
- §5.4 Acceptance curve (labeled as illustrative) → Task 1 steps 2-3 ✓
- §5.5 WTP curve (labeled as illustrative) → Task 2 steps 1, 3-4 ✓
- §5.6 Demand profiles → Task 3 ✓
- §5.7 Expiry 90 ticks → Task 1 step 1 ✓
- §5.8 Demand suppression → Task 2 step 2 ✓
- §5.9 Policy Verdict panel → Task 8 ✓
- §6 Component interaction map — all files in scope touched ✓
- §7 frontend-design to be invoked during implementation for final visual pass ✓
- §8 Success criteria — tested in browser steps per Task 4-8 ✓
