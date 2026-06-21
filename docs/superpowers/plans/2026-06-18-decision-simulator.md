# Decision Simulator + Real Metrics Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the formula-based PM metrics with a real per-request/per-partner lifecycle simulation, run as two parallel city instances (Control = flat pricing, Treatment = surge), with policy controls (surge cap, threshold sensitivity, relocation strength, flat-pricing toggle), a scenario player, and an expanded metrics deck — all computed from literal event counts, not formulas.

**Architecture:** ES modules loaded via `<script type="module">` from `index.html` (zero build step, zero npm install). Pure-function simulation core (`scripts/sim/*.js`) testable headlessly via `node --test`; thin DOM rendering layer (`ui/*.js`) wires two engine instances to the page.

**Tech Stack:** Vanilla JS (ES modules), Chart.js (already a CDN dependency, unchanged), Node's built-in `node:test` + `node:assert` for unit tests (no new dependencies).

## Global Constraints

- No build step, no npm install, no new runtime dependencies — everything must run by opening `index.html` in a browser.
- `engine.js`'s simulation logic must be pure functions of `(state, policy, ...inputs, rng)` → `{ state, events }` so it's testable via `node --test` without a DOM.
- Anything not backed by Layer 1/2 real data (accept-probability curve, expiry window, service duration, commission rate, base price) must be a named constant in `policy.js` and labeled "modeled, not measured" in the UI — per the spec's anti-overclaiming requirement.
- `computeDemand`-equivalent logic (now `computeDemandIndex` in `zones-data.js`) must reproduce the existing real Layer 1/2 data untouched — copy values exactly, do not regenerate.
- Spec reference: `docs/superpowers/specs/2026-06-18-decision-simulator-design.md`

---

### Task 1: Project scaffolding + zones-data.js

**Files:**
- Create: `package.json`
- Create: `scripts/sim/zones-data.js`
- Create: `scripts/sim/__tests__/zones-data.test.js`
- Modify: `.gitignore` (no change needed — already ignores `data/raw/`; verify `node_modules` line not needed since no deps)

**Interfaces:**
- Produces: `UBER_HOURLY` (number[24]), `ZONES` (array of `{name, pop, income}`), `SVC_PROFILES` (object keyed by service), `EV_CFG` (object keyed by event), `TILE_COLORS` (array of `{max,bg,txt,sub}`), `baseDemandWeight(zone) -> number`, `getHourMultiplier(simMin, svcKey) -> number`, `computeDemandIndex(zone, zoneIdx, simMin, svcKey, activeEventKey, rng) -> number`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "surge-simulator",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test scripts/sim/__tests__/"
  }
}
```

- [ ] **Step 2: Write the failing test**

```js
// scripts/sim/__tests__/zones-data.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { UBER_HOURLY, ZONES, SVC_PROFILES, baseDemandWeight, getHourMultiplier, computeDemandIndex } from '../zones-data.js';

test('UBER_HOURLY has 24 hours, normalised 0-1, peak is 1', () => {
  assert.equal(UBER_HOURLY.length, 24);
  assert.ok(UBER_HOURLY.every(v => v >= 0 && v <= 1));
  assert.equal(Math.max(...UBER_HOURLY), 1);
});

test('ZONES has 12 named zones with pop/income in 0-1', () => {
  assert.equal(ZONES.length, 12);
  for (const z of ZONES) {
    assert.ok(typeof z.name === 'string' && z.name.length > 0);
    assert.ok(z.pop >= 0 && z.pop <= 1);
    assert.ok(z.income >= 0 && z.income <= 1);
  }
});

test('baseDemandWeight blends pop and income 70/30', () => {
  assert.equal(baseDemandWeight({ pop: 1, income: 0 }), 0.7);
  assert.equal(baseDemandWeight({ pop: 0, income: 1 }), 0.3);
});

test('getHourMultiplier interpolates between hours', () => {
  const atHour9 = getHourMultiplier(9 * 60, 'all');
  const atHour9And30 = getHourMultiplier(9 * 60 + 30, 'all');
  assert.equal(atHour9, SVC_PROFILES.all[9]);
  assert.notEqual(atHour9And30, atHour9);
});

test('computeDemandIndex is deterministic for a fixed rng and stays in [0.05, 1]', () => {
  const fixedRng = () => 0.5;
  const d = computeDemandIndex(ZONES[0], 0, 9 * 60, 'all', null, fixedRng);
  assert.ok(d >= 0.05 && d <= 1);
});

test('computeDemandIndex boosts zones included in an active event', () => {
  const fixedRng = () => 0.5;
  const withoutEvent = computeDemandIndex(ZONES[0], 0, 13 * 60, 'all', null, fixedRng);
  const withEvent = computeDemandIndex(ZONES[0], 0, 13 * 60, 'all', 'heat', fixedRng);
  assert.ok(withEvent >= withoutEvent);
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/zones-data.test.js`
Expected: FAIL — `Cannot find module '../zones-data.js'`

- [ ] **Step 4: Write `scripts/sim/zones-data.js`**

```js
// scripts/sim/zones-data.js
//
// REAL DATA, unchanged from the existing index.html:
// - UBER_HOURLY: Uber Movement Bangalore 2018 Q1-Q4 hourly mean travel time, pooled,
//   min-max normalised 0-1. See DATASETS.md for full methodology.
// - ZONES pop: Census 2011 BBMP ward population, ward-mapped. See DATASETS.md.
// ZONES income, SVC_PROFILES, EV_CFG remain ESTIMATED/modeled — see DATASETS.md.

export const UBER_HOURLY = [0.11,0.063,0,0.004,0.047,0.102,0.214,0.441,0.653,0.751,0.746,0.741,0.719,0.664,0.657,0.71,0.782,0.901,1,0.901,0.699,0.531,0.368,0.215];

export const ZONES = [
  {name:'Koramangala', pop:0.277, income:0.88},
  {name:'Indiranagar',  pop:0.877, income:0.90},
  {name:'HSR Layout',   pop:1,     income:0.79},
  {name:'Whitefield',   pop:0.61,  income:0.72},
  {name:'Marathahalli', pop:0.319, income:0.65},
  {name:'Electronic City',pop:0.757, income:0.61},
  {name:'Jayanagar',    pop:0.18,  income:0.75},
  {name:'JP Nagar',     pop:0,     income:0.68},
  {name:'Hebbal',       pop:0.19,  income:0.59},
  {name:'BTM Layout',   pop:0.685, income:0.71},
  {name:'Yelahanka',    pop:0.41,  income:0.52},
  {name:'Bannerghatta', pop:0.863, income:0.60}
];

export const SVC_PROFILES = {
  all:       [0.15,0.09,0.06,0.05,0.08,0.16,0.34,0.58,0.80,0.88,0.83,0.77,0.73,0.75,0.78,0.82,0.88,0.96,1.00,0.90,0.78,0.62,0.43,0.25],
  ac:        [0.08,0.05,0.04,0.04,0.05,0.09,0.18,0.38,0.62,0.78,0.88,0.95,1.00,0.98,0.96,0.90,0.82,0.72,0.58,0.45,0.32,0.20,0.12,0.08],
  plumbing:  [0.18,0.10,0.07,0.06,0.09,0.20,0.44,0.70,0.88,0.90,0.82,0.72,0.65,0.68,0.72,0.78,0.85,0.92,0.95,1.00,0.85,0.68,0.48,0.30],
  cleaning:  [0.10,0.06,0.04,0.04,0.06,0.12,0.30,0.60,0.90,1.00,0.95,0.80,0.65,0.55,0.50,0.52,0.58,0.65,0.70,0.65,0.55,0.42,0.28,0.16],
  electrical:[0.12,0.07,0.05,0.04,0.07,0.14,0.32,0.54,0.76,0.86,0.84,0.78,0.74,0.76,0.80,0.84,0.90,0.96,1.00,0.88,0.74,0.58,0.40,0.22]
};

export const EV_CFG = {
  heat:     {zones:[0,1,9,6],   boost:0.38},
  rain:     {zones:[2,4,7,11],  boost:0.32},
  festival: {zones:[0,1,3,6],   boost:0.27},
  eve:      {zones:[0,1,2,9,6], boost:0.22}
};

export const TILE_COLORS = [
  {max:1.05, bg:'#0e3d30', txt:'#4dd4a8', sub:'#2d9e7a'},
  {max:1.3,  bg:'#0b3d2a', txt:'#2d9e7a', sub:'#1a7a5e'},
  {max:1.65, bg:'#3d2a00', txt:'#ffb300', sub:'#d4870a'},
  {max:2.1,  bg:'#3d1200', txt:'#ff7043', sub:'#c44a28'},
  {max:99,   bg:'#2d0800', txt:'#ff5252', sub:'#8b1a0a'}
];

export function baseDemandWeight(zone) {
  return zone.pop * 0.7 + zone.income * 0.3;
}

export function getHourMultiplier(simMin, svcKey) {
  const h = Math.floor(simMin / 60) % 24;
  const frac = (simMin % 60) / 60;
  const profile = SVC_PROFILES[svcKey];
  const cur = profile[h];
  const nxt = profile[(h + 1) % 24];
  return cur + (nxt - cur) * frac;
}

export function computeDemandIndex(zone, zoneIdx, simMin, svcKey, activeEventKey, rng) {
  const hMul = getHourMultiplier(simMin, svcKey);
  let d = baseDemandWeight(zone) * hMul;
  if (activeEventKey && EV_CFG[activeEventKey].zones.includes(zoneIdx)) {
    d = Math.min(1.0, d + EV_CFG[activeEventKey].boost * hMul);
  }
  return Math.max(0.05, Math.min(1.0, d + (rng() - 0.5) * 0.06));
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/zones-data.test.js`
Expected: PASS (6 tests)

- [ ] **Step 6: Commit**

```bash
git add package.json scripts/sim/zones-data.js scripts/sim/__tests__/zones-data.test.js
git commit -m "Add zones-data.js module with existing real Layer 1/2 data, unit tested"
```

---

### Task 2: Core primitives — rng.js, entities.js, policy.js

**Files:**
- Create: `scripts/sim/rng.js`
- Create: `scripts/sim/entities.js`
- Create: `scripts/sim/policy.js`
- Create: `scripts/sim/__tests__/rng.test.js`
- Create: `scripts/sim/__tests__/entities.test.js`
- Create: `scripts/sim/__tests__/policy.test.js`

**Interfaces:**
- Consumes: nothing (foundational)
- Produces: `createRng(seed) -> () => number`; `createRequest({zoneIdx, createdAtTick}) -> Request`, `createPartner({zoneIdx}) -> Partner`, `resetEntityIds()`; `createPolicy(overrides) -> PolicyConfig`, `validatePolicy(policy) -> string[]`, `surgeMultiplier(ratio, policy) -> number`, `BASE_THRESHOLDS`, `BASE_MULTIPLIERS`

- [ ] **Step 1: Write the failing test for rng.js**

```js
// scripts/sim/__tests__/rng.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../rng.js';

test('same seed produces the same sequence', () => {
  const a = createRng(42);
  const b = createRng(42);
  const seqA = [a(), a(), a()];
  const seqB = [b(), b(), b()];
  assert.deepEqual(seqA, seqB);
});

test('different seeds produce different sequences', () => {
  const a = createRng(1);
  const b = createRng(2);
  assert.notEqual(a(), b());
});

test('values stay within [0, 1)', () => {
  const rng = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1);
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/rng.test.js`
Expected: FAIL — `Cannot find module '../rng.js'`

- [ ] **Step 3: Write `scripts/sim/rng.js`**

```js
// scripts/sim/rng.js
// Deterministic seeded PRNG (mulberry32) so engine ticks are reproducible in tests.
export function createRng(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/rng.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Write the failing test for entities.js**

```js
// scripts/sim/__tests__/entities.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequest, createPartner, resetEntityIds } from '../entities.js';

test('createRequest starts queued with attempts 0 and no locked price', () => {
  resetEntityIds();
  const r = createRequest({ zoneIdx: 3, createdAtTick: 5 });
  assert.equal(r.zoneIdx, 3);
  assert.equal(r.createdAtTick, 5);
  assert.equal(r.status, 'queued');
  assert.equal(r.attempts, 0);
  assert.equal(r.lockedPrice, null);
  assert.equal(r.offeredToPartnerId, null);
});

test('createPartner starts idle in its zone', () => {
  resetEntityIds();
  const p = createPartner({ zoneIdx: 2 });
  assert.equal(p.zoneIdx, 2);
  assert.equal(p.status, 'idle');
  assert.equal(p.busyUntilTick, null);
});

test('ids are unique and reset by resetEntityIds', () => {
  resetEntityIds();
  const r1 = createRequest({ zoneIdx: 0, createdAtTick: 0 });
  const r2 = createRequest({ zoneIdx: 0, createdAtTick: 0 });
  assert.notEqual(r1.id, r2.id);
  resetEntityIds();
  const r3 = createRequest({ zoneIdx: 0, createdAtTick: 0 });
  assert.equal(r3.id, r1.id);
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/entities.test.js`
Expected: FAIL — `Cannot find module '../entities.js'`

- [ ] **Step 7: Write `scripts/sim/entities.js`**

```js
// scripts/sim/entities.js
let requestSeq = 0;
let partnerSeq = 0;

export function createRequest({ zoneIdx, createdAtTick }) {
  return {
    id: `r${requestSeq++}`,
    zoneIdx,
    createdAtTick,
    status: 'queued', // 'queued' | 'accepted' | 'fulfilled' | 'expired'
    offeredToPartnerId: null,
    lockedPrice: null,
    attempts: 0
  };
}

export function createPartner({ zoneIdx }) {
  return {
    id: `p${partnerSeq++}`,
    zoneIdx,
    status: 'idle', // 'idle' | 'busy'
    busyUntilTick: null
  };
}

export function resetEntityIds() {
  requestSeq = 0;
  partnerSeq = 0;
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/entities.test.js`
Expected: PASS (3 tests)

- [ ] **Step 9: Write the failing test for policy.js**

```js
// scripts/sim/__tests__/policy.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPolicy, validatePolicy, surgeMultiplier } from '../policy.js';

test('createPolicy returns sensible defaults', () => {
  const p = createPolicy();
  assert.equal(p.surgeCap, 3.0);
  assert.equal(p.flatPricing, false);
  assert.equal(p.maxOffersPerRequest, 3);
});

test('createPolicy applies overrides', () => {
  const p = createPolicy({ surgeCap: 1.5, flatPricing: true });
  assert.equal(p.surgeCap, 1.5);
  assert.equal(p.flatPricing, true);
  assert.equal(p.maxOffersPerRequest, 3); // untouched default still present
});

test('validatePolicy flags out-of-range values', () => {
  const errors = validatePolicy(createPolicy({ surgeCap: 10, relocationStrength: 2 }));
  assert.ok(errors.some(e => e.includes('surgeCap')));
  assert.ok(errors.some(e => e.includes('relocationStrength')));
});

test('validatePolicy returns no errors for defaults', () => {
  assert.deepEqual(validatePolicy(createPolicy()), []);
});

test('surgeMultiplier returns 1.0 when flatPricing is on, regardless of ratio', () => {
  const p = createPolicy({ flatPricing: true });
  assert.equal(surgeMultiplier(5, p), 1.0);
});

test('surgeMultiplier follows the threshold ladder and respects the cap', () => {
  const p = createPolicy({ surgeCap: 3.0 });
  assert.equal(surgeMultiplier(0.1, p), 1.0);
  assert.equal(surgeMultiplier(0.6, p), 1.2);
  assert.equal(surgeMultiplier(0.95, p), 1.8);
  assert.ok(surgeMultiplier(10, p) <= 3.0);
});

test('surgeMultiplier respects a lower surgeCap', () => {
  const p = createPolicy({ surgeCap: 1.5 });
  assert.equal(surgeMultiplier(10, p), 1.5);
});

test('thresholdScale shifts when surge kicks in', () => {
  const loose = createPolicy({ thresholdScale: 1.3 });
  const tight = createPolicy({ thresholdScale: 0.7 });
  // The same ratio should produce surge sooner (>=) under a tighter scale
  assert.ok(surgeMultiplier(0.6, tight) >= surgeMultiplier(0.6, loose));
});
```

- [ ] **Step 10: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/policy.test.js`
Expected: FAIL — `Cannot find module '../policy.js'`

- [ ] **Step 11: Write `scripts/sim/policy.js`**

```js
// scripts/sim/policy.js
//
// PolicyConfig holds every "marketplace mechanics" constant. None of these are
// sourced from real data (see DATASETS.md / README "modeled, not measured") —
// they are designed assumptions, same status as the original surge thresholds.

export const BASE_THRESHOLDS = [0.55, 0.72, 0.90, 1.10, 1.35, 1.60];
export const BASE_MULTIPLIERS = [1.0, 1.2, 1.5, 1.8, 2.2, 2.5];

export function createPolicy(overrides = {}) {
  return {
    surgeCap: 3.0,
    thresholdScale: 1.0,
    flatPricing: false,
    relocationStrength: 0.5,
    relocationThreshold: 1.8,
    relocationCostRate: 0.05,
    maxOffersPerRequest: 3,
    maxWaitTicks: 3,
    spawnRate: 1.6,
    serviceDurationTicks: 4,
    basePrice: 599,
    payoutRate: 0.7,
    acceptBaseProb: 0.5,
    acceptSurgeBonus: 0.25,
    ...overrides
  };
}

export function validatePolicy(policy) {
  const errors = [];
  if (policy.surgeCap < 1.0 || policy.surgeCap > 5.0) errors.push('surgeCap must be between 1.0 and 5.0');
  if (policy.thresholdScale < 0.1 || policy.thresholdScale > 3.0) errors.push('thresholdScale must be between 0.1 and 3.0');
  if (policy.relocationStrength < 0 || policy.relocationStrength > 1) errors.push('relocationStrength must be between 0 and 1');
  if (policy.relocationCostRate < 0 || policy.relocationCostRate > 1) errors.push('relocationCostRate must be between 0 and 1');
  if (policy.maxOffersPerRequest < 1) errors.push('maxOffersPerRequest must be at least 1');
  return errors;
}

export function surgeMultiplier(ratio, policy) {
  if (policy.flatPricing) return 1.0;
  const scaled = BASE_THRESHOLDS.map(t => t * policy.thresholdScale);
  let mult;
  if (ratio < scaled[0]) mult = BASE_MULTIPLIERS[0];
  else if (ratio < scaled[1]) mult = BASE_MULTIPLIERS[1];
  else if (ratio < scaled[2]) mult = BASE_MULTIPLIERS[2];
  else if (ratio < scaled[3]) mult = BASE_MULTIPLIERS[3];
  else if (ratio < scaled[4]) mult = BASE_MULTIPLIERS[4];
  else if (ratio < scaled[5]) mult = BASE_MULTIPLIERS[5];
  else mult = 1.0 + ratio * 1.2;
  return Math.min(policy.surgeCap, mult);
}
```

- [ ] **Step 12: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/policy.test.js`
Expected: PASS (7 tests)

- [ ] **Step 13: Commit**

```bash
git add scripts/sim/rng.js scripts/sim/entities.js scripts/sim/policy.js scripts/sim/__tests__/rng.test.js scripts/sim/__tests__/entities.test.js scripts/sim/__tests__/policy.test.js
git commit -m "Add rng, entities, and policy primitives for the simulation engine"
```

---

### Task 3: engine.js part 1 — state, zoneSurge, spawnRequests, expireStale

**Files:**
- Create: `scripts/sim/engine.js`
- Create: `scripts/sim/__tests__/engine.test.js`

**Interfaces:**
- Consumes: `createPartner` from `entities.js`, `computeDemandIndex` from `zones-data.js`, `surgeMultiplier` from `policy.js`, `createRng` from `rng.js`
- Produces: `createInitialState(zones, partnersPerZone) -> CityState`, `zoneSurge(state, zoneIdx, policy) -> number`, `spawnRequests(state, policy, svcKey, activeEventKey, rng, demandOverride) -> {state, events}`, `expireStale(state, policy) -> {state, events}`

- [ ] **Step 1: Write the failing tests**

```js
// scripts/sim/__tests__/engine.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, zoneSurge, spawnRequests, expireStale } from '../engine.js';
import { createPolicy } from '../policy.js';
import { createRng } from '../rng.js';
import { resetEntityIds } from '../entities.js';

const ZONES = [
  { name: 'A', pop: 1, income: 1 },
  { name: 'B', pop: 0.2, income: 0.2 }
];

test('createInitialState builds zones with demand 0 and the right partner counts', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [3, 1]);
  assert.equal(state.tick, 0);
  assert.equal(state.zones.length, 2);
  assert.equal(state.zones[0].demand, 0);
  assert.equal(state.partners.length, 4);
  assert.equal(state.partners.filter(p => p.zoneIdx === 0).length, 3);
  assert.equal(state.partners.filter(p => p.zoneIdx === 1).length, 1);
});

test('zoneSurge returns 1.0 for zero demand', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy();
  assert.equal(zoneSurge(state, 0, policy), 1.0);
});

test('spawnRequests adds requests proportional to demand and updates zone demand', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ spawnRate: 10 });
  const rng = createRng(1);
  const { state: next, events } = spawnRequests(state, policy, 'all', null, rng, null);
  assert.ok(next.requests.length > 0);
  assert.equal(events.length, next.requests.length);
  assert.ok(events.every(e => e.type === 'spawned'));
  assert.ok(next.zones[0].demand > 0);
});

test('expireStale marks queued requests past maxWaitTicks as expired with a price/surge', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ maxWaitTicks: 2 });
  state = { ...state, tick: 5, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 1, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const { state: next, events } = expireStale(state, policy);
  assert.equal(next.requests[0].status, 'expired');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'expired');
  assert.ok(events[0].price > 0);
});

test('expireStale leaves fresh queued requests alone', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ maxWaitTicks: 5 });
  state = { ...state, tick: 2, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 1, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const { state: next, events } = expireStale(state, policy);
  assert.equal(next.requests[0].status, 'queued');
  assert.equal(events.length, 0);
});

test('expireStale also expires requests that exhausted maxOffersPerRequest', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ maxWaitTicks: 100, maxOffersPerRequest: 2 });
  state = { ...state, tick: 2, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 1, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 2 }
  ]};
  const { state: next } = expireStale(state, policy);
  assert.equal(next.requests[0].status, 'expired');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/engine.test.js`
Expected: FAIL — `Cannot find module '../engine.js'`

- [ ] **Step 3: Write `scripts/sim/engine.js` (part 1 of 3 — appended to in Tasks 4-5)**

```js
// scripts/sim/engine.js
import { createPartner } from './entities.js';
import { computeDemandIndex } from './zones-data.js';
import { surgeMultiplier } from './policy.js';

export function createInitialState(zones, partnersPerZone) {
  return {
    tick: 0,
    simMin: 9 * 60,
    zones: zones.map(z => ({ ...z, demand: 0 })),
    requests: [],
    partners: zones.flatMap((z, zi) =>
      Array.from({ length: partnersPerZone[zi] }, () => createPartner({ zoneIdx: zi }))
    )
  };
}

export function zoneSurge(state, zoneIdx, policy) {
  const zone = state.zones[zoneIdx];
  const partnerCount = state.partners.filter(p => p.zoneIdx === zoneIdx).length;
  const ratio = zone.demand / Math.max(0.5, partnerCount / 10);
  return surgeMultiplier(ratio, policy);
}

export function spawnRequests(state, policy, svcKey, activeEventKey, rng, demandOverride) {
  const newRequests = [];
  const newZones = state.zones.map((zone, zi) => {
    let demand = computeDemandIndex(zone, zi, state.simMin, svcKey, activeEventKey, rng);
    if (demandOverride && demandOverride.zoneIdx === zi) {
      demand = Math.min(1.0, demand + demandOverride.boost);
    }
    const count = Math.round(demand * policy.spawnRate);
    for (let k = 0; k < count; k++) {
      newRequests.push({
        id: `r${state.tick}_${zi}_${k}`,
        zoneIdx: zi,
        createdAtTick: state.tick,
        status: 'queued',
        offeredToPartnerId: null,
        lockedPrice: null,
        attempts: 0
      });
    }
    return { ...zone, demand };
  });
  return {
    state: { ...state, zones: newZones, requests: [...state.requests, ...newRequests] },
    events: newRequests.map(r => ({ type: 'spawned', zoneIdx: r.zoneIdx }))
  };
}

export function expireStale(state, policy) {
  const events = [];
  const requests = state.requests.map(r => {
    if (r.status !== 'queued') return r;
    const tooOld = state.tick - r.createdAtTick >= policy.maxWaitTicks;
    const tooManyAttempts = r.attempts >= policy.maxOffersPerRequest;
    if (tooOld || tooManyAttempts) {
      const surge = zoneSurge(state, r.zoneIdx, policy);
      const price = r.lockedPrice ?? policy.basePrice * surge;
      events.push({ type: 'expired', zoneIdx: r.zoneIdx, price, surge });
      return { ...r, status: 'expired' };
    }
    return r;
  });
  return { state: { ...state, requests }, events };
}
```

Note: `spawnRequests` builds request ids directly here (not via `entities.createRequest`) so each id is deterministic and collision-free across ticks without relying on a shared module-level counter — important once two parallel `CityEngine` lanes run side by side. `entities.js`'s `createRequest`/`createPartner` are still used for `createInitialState`'s partner roster and stay covered by Task 2's tests.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/engine.test.js`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add scripts/sim/engine.js scripts/sim/__tests__/engine.test.js
git commit -m "Add engine.js state/spawn/expiry logic, unit tested"
```

---

### Task 4: engine.js part 2 — matchAndOffer (multi-hop matching)

**Files:**
- Modify: `scripts/sim/engine.js` (append `matchAndOffer`)
- Modify: `scripts/sim/__tests__/engine.test.js` (append tests)

**Interfaces:**
- Consumes: `zoneSurge` from Task 3
- Produces: `matchAndOffer(state, policy, rng) -> {state, events}` — events of type `offered`, `accepted`, `rejected`; mutates `request.attempts`, `request.lockedPrice`, `request.status`, `request.offeredToPartnerId`, `partner.status`, `partner.busyUntilTick`

- [ ] **Step 1: Write the failing tests (append to `engine.test.js`)**

```js
// append to scripts/sim/__tests__/engine.test.js
import { matchAndOffer } from '../engine.js';

test('matchAndOffer offers a queued request to an idle partner and locks the price', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]);
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy({ acceptBaseProb: 1, acceptSurgeBonus: 0 }); // always accepts
  const rng = createRng(1);
  const { state: next, events } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'accepted');
  assert.ok(next.requests[0].lockedPrice > 0);
  assert.equal(next.requests[0].offeredToPartnerId, next.partners[0].id);
  assert.equal(next.partners[0].status, 'busy');
  assert.ok(events.some(e => e.type === 'offered'));
  assert.ok(events.some(e => e.type === 'accepted'));
});

test('matchAndOffer re-offers to a second partner in the same tick after a rejection (multi-hop)', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [2, 0]); // 2 idle partners in zone 0
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy({ acceptBaseProb: 0.5, acceptSurgeBonus: 0, maxOffersPerRequest: 3 }); // first call rejects, second accepts
  let callCount = 0;
  const rng = () => { callCount += 1; return callCount === 1 ? 0.99 : 0.0; }; // reject first offer, accept second
  const { state: next, events } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'accepted');
  assert.equal(next.requests[0].attempts, 2);
  assert.equal(events.filter(e => e.type === 'offered').length, 2);
  assert.equal(events.filter(e => e.type === 'rejected').length, 1);
});

test('matchAndOffer expires-by-attempts is left to expireStale, not matchAndOffer itself', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]); // only 1 partner, will reject every time
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy({ acceptBaseProb: 0, acceptSurgeBonus: 0, maxOffersPerRequest: 2 });
  const rng = () => 0.99; // always reject
  const { state: next } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'queued'); // still queued, attempts capped at maxOffersPerRequest
  assert.equal(next.requests[0].attempts, 1); // only 1 idle partner existed, so only 1 attempt was possible
});

test('matchAndOffer does not touch requests with no idle partners available', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [0, 0]); // no partners anywhere
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy();
  const rng = createRng(1);
  const { state: next, events } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'queued');
  assert.equal(events.length, 0);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/engine.test.js`
Expected: FAIL — `matchAndOffer is not a function`

- [ ] **Step 3: Append `matchAndOffer` to `scripts/sim/engine.js`**

```js
// append to scripts/sim/engine.js

export function matchAndOffer(state, policy, rng) {
  const events = [];
  const requests = state.requests.map(r => ({ ...r }));
  const partners = state.partners.map(p => ({ ...p }));

  for (let zi = 0; zi < state.zones.length; zi++) {
    const surge = zoneSurge(state, zi, policy);
    const queued = requests
      .filter(r => r.zoneIdx === zi && r.status === 'queued')
      .sort((a, b) => a.createdAtTick - b.createdAtTick);

    for (const req of queued) {
      const tried = new Set();
      while (req.status === 'queued' && req.attempts < policy.maxOffersPerRequest) {
        const partner = partners.find(p => p.zoneIdx === zi && p.status === 'idle' && !tried.has(p.id));
        if (!partner) break;
        tried.add(partner.id);
        req.attempts += 1;
        if (req.lockedPrice == null) req.lockedPrice = policy.basePrice * surge;
        events.push({ type: 'offered', zoneIdx: zi, surge });

        const acceptProb = Math.min(0.97, policy.acceptBaseProb + policy.acceptSurgeBonus * (surge - 1));
        if (rng() < acceptProb) {
          req.status = 'accepted';
          req.offeredToPartnerId = partner.id;
          partner.status = 'busy';
          partner.busyUntilTick = state.tick + policy.serviceDurationTicks;
          events.push({ type: 'accepted', zoneIdx: zi, surge });
        } else {
          events.push({ type: 'rejected', zoneIdx: zi, surge });
        }
      }
    }
  }

  return { state: { ...state, requests, partners }, events };
}
```

`req` and `partner` here are references into the freshly-cloned `requests`/`partners` arrays (the `.map(o => ({...o}))` clones each element once; `.filter`/`.sort`/`.find` return references to those same clones), so mutating `req.status` or `partner.status` in the loop mutates the array entries directly — no extra reassignment needed before returning.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/engine.test.js`
Expected: PASS (10 tests total — 6 from Task 3 + 4 new)

- [ ] **Step 5: Commit**

```bash
git add scripts/sim/engine.js scripts/sim/__tests__/engine.test.js
git commit -m "Add multi-hop matchAndOffer to engine.js: same-tick re-offer on rejection"
```

---

### Task 5: engine.js part 3 — completeJobs, relocatePartners, tick() composition

**Files:**
- Modify: `scripts/sim/engine.js` (append `completeJobs`, `relocatePartners`, `tick`)
- Modify: `scripts/sim/__tests__/engine.test.js` (append tests)

**Interfaces:**
- Consumes: `zoneSurge`, `spawnRequests`, `expireStale`, `matchAndOffer` from Tasks 3-4
- Produces: `completeJobs(state) -> {state, events}` (event type `fulfilled`); `relocatePartners(state, policy, rng) -> {state, events}` (event type `relocated`); `tick(state, policy, svcKey, activeEventKey, rng, demandOverride) -> {state, events, snapshot}` — the full per-tick pipeline, pruning old terminal requests and returning `snapshot: {busyPartners, totalPartners}`

- [ ] **Step 1: Write the failing tests (append to `engine.test.js`)**

```js
// append to scripts/sim/__tests__/engine.test.js
import { completeJobs, relocatePartners, tick } from '../engine.js';

test('completeJobs fulfills an accepted request once its partner reaches busyUntilTick', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]);
  const partnerId = state.partners[0].id;
  state = {
    ...state,
    tick: 4,
    partners: [{ ...state.partners[0], status: 'busy', busyUntilTick: 4 }],
    requests: [{ id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'accepted', offeredToPartnerId: partnerId, lockedPrice: 700, attempts: 1 }]
  };
  const { state: next, events } = completeJobs(state);
  assert.equal(next.requests[0].status, 'fulfilled');
  assert.equal(next.partners[0].status, 'idle');
  assert.equal(next.partners[0].busyUntilTick, null);
  assert.deepEqual(events, [{ type: 'fulfilled', zoneIdx: 0, price: 700, surge: 700 / 599 }]);
});

test('completeJobs leaves an accepted request alone if its partner is still busy', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]);
  const partnerId = state.partners[0].id;
  state = {
    ...state,
    tick: 2,
    partners: [{ ...state.partners[0], status: 'busy', busyUntilTick: 4 }],
    requests: [{ id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'accepted', offeredToPartnerId: partnerId, lockedPrice: 700, attempts: 1 }]
  };
  const { state: next, events } = completeJobs(state);
  assert.equal(next.requests[0].status, 'accepted');
  assert.equal(next.partners[0].status, 'busy');
  assert.equal(events.length, 0);
});

test('relocatePartners moves an idle partner from a low-surge zone to the highest-surge zone and charges a cost', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 1]);
  state = { ...state, zones: [{ ...state.zones[0], demand: 0 }, { ...state.zones[1], demand: 1 }] };
  const policy = createPolicy({ relocationStrength: 1, relocationThreshold: 0.1, relocationCostRate: 0.1 });
  const rng = createRng(1);
  const { state: next, events } = relocatePartners(state, policy, rng);
  const movedPartner = next.partners.find(p => p.id === state.partners[0].id);
  assert.equal(movedPartner.zoneIdx, 1);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'relocated');
  assert.ok(events[0].cost > 0);
});

test('relocatePartners does nothing when no zone is above relocationThreshold', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 1]);
  const policy = createPolicy({ relocationThreshold: 10 });
  const rng = createRng(1);
  const { state: next, events } = relocatePartners(state, policy, rng);
  assert.deepEqual(next.partners.map(p => p.zoneIdx), state.partners.map(p => p.zoneIdx));
  assert.equal(events.length, 0);
});

test('tick composes the full pipeline and advances the clock and tick counter', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [4, 4]);
  const policy = createPolicy();
  const rng = createRng(99);
  const { state: next, events, snapshot } = tick(state, policy, 'all', null, rng, null);
  assert.equal(next.tick, 1);
  assert.equal(next.simMin, state.simMin + 4);
  assert.ok(Array.isArray(events));
  assert.equal(typeof snapshot.busyPartners, 'number');
  assert.equal(snapshot.totalPartners, 8);
});

test('tick wraps simMin back to 6am at the end of the day, like the original simulator', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [4, 4]);
  state = { ...state, simMin: 24 * 60 - 2 };
  const policy = createPolicy();
  const rng = createRng(99);
  const { state: next } = tick(state, policy, 'all', null, rng, null);
  assert.equal(next.simMin, 6 * 60);
});

test('tick prunes terminal requests older than 10 ticks to bound memory growth', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [2, 2]);
  state = { ...state, tick: 20, requests: [
    { id: 'old', zoneIdx: 0, createdAtTick: 1, status: 'fulfilled', offeredToPartnerId: null, lockedPrice: 599, attempts: 1 },
    { id: 'recent', zoneIdx: 0, createdAtTick: 19, status: 'fulfilled', offeredToPartnerId: null, lockedPrice: 599, attempts: 1 }
  ]};
  const policy = createPolicy({ spawnRate: 0 });
  const rng = createRng(1);
  const { state: next } = tick(state, policy, 'all', null, rng, null);
  assert.ok(!next.requests.some(r => r.id === 'old'));
  assert.ok(next.requests.some(r => r.id === 'recent'));
});

test('a lower surgeCap produces lower cumulative GMV than a higher cap under identical demand', () => {
  resetEntityIds();
  const runFor = (surgeCap, ticks) => {
    let state = createInitialState(ZONES, [3, 3]);
    const policy = createPolicy({ surgeCap, acceptBaseProb: 1, acceptSurgeBonus: 0 });
    const rng = createRng(123);
    let gmv = 0;
    for (let i = 0; i < ticks; i++) {
      const result = tick(state, policy, 'all', null, rng, null);
      state = result.state;
      gmv += result.events.filter(e => e.type === 'fulfilled').reduce((s, e) => s + e.price, 0);
    }
    return gmv;
  };
  const lowCapGmv = runFor(1.2, 30);
  const highCapGmv = runFor(3.0, 30);
  assert.ok(highCapGmv >= lowCapGmv);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/engine.test.js`
Expected: FAIL with "completeJobs is not a function"

- [ ] **Step 3: Append completeJobs, relocatePartners, tick to scripts/sim/engine.js**

```js
// append to scripts/sim/engine.js

export function completeJobs(state) {
  const events = [];
  const requests = state.requests.map(r => {
    if (r.status !== 'accepted') return r;
    const partner = state.partners.find(p => p.id === r.offeredToPartnerId);
    if (partner && state.tick >= partner.busyUntilTick) {
      events.push({ type: 'fulfilled', zoneIdx: r.zoneIdx, price: r.lockedPrice, surge: r.lockedPrice / 599 });
      return { ...r, status: 'fulfilled' };
    }
    return r;
  });
  const partners = state.partners.map(p => {
    if (p.status === 'busy' && state.tick >= p.busyUntilTick) {
      return { ...p, status: 'idle', busyUntilTick: null };
    }
    return p;
  });
  return { state: { ...state, partners, requests }, events };
}

export function relocatePartners(state, policy, rng) {
  const events = [];
  const surges = state.zones.map((_, zi) => zoneSurge(state, zi, policy));
  const maxSurge = Math.max(...surges);
  const targetZone = surges.indexOf(maxSurge);
  if (maxSurge < policy.relocationThreshold) {
    return { state, events };
  }
  const partners = state.partners.map(p => {
    if (p.status !== 'idle' || p.zoneIdx === targetZone) return p;
    const fromSurge = surges[p.zoneIdx];
    if (fromSurge >= maxSurge) return p;
    if (rng() < policy.relocationStrength) {
      const avgPrice = policy.basePrice * 1.5;
      events.push({ type: 'relocated', cost: policy.relocationCostRate * avgPrice });
      return { ...p, zoneIdx: targetZone };
    }
    return p;
  });
  return { state: { ...state, partners }, events };
}

export function tick(state, policy, svcKey, activeEventKey, rng, demandOverride) {
  let events = [];
  let s = state;

  let step = spawnRequests(s, policy, svcKey, activeEventKey, rng, demandOverride);
  s = step.state; events = events.concat(step.events);

  step = expireStale(s, policy);
  s = step.state; events = events.concat(step.events);

  step = matchAndOffer(s, policy, rng);
  s = step.state; events = events.concat(step.events);

  step = completeJobs(s);
  s = step.state; events = events.concat(step.events);

  step = relocatePartners(s, policy, rng);
  s = step.state; events = events.concat(step.events);

  const requests = s.requests.filter(r =>
    r.status === 'queued' || r.status === 'accepted' || (s.tick - r.createdAtTick) < 10
  );

  const busyPartners = s.partners.filter(p => p.status === 'busy').length;

  let nextSimMin = s.simMin + 4;
  if (nextSimMin >= 24 * 60) nextSimMin = 6 * 60;

  return {
    state: { ...s, requests, tick: s.tick + 1, simMin: nextSimMin },
    events,
    snapshot: { busyPartners, totalPartners: s.partners.length }
  };
}
```

`simMin` advances by a fixed 4 simulated minutes per `tick()` call, mirroring the original code's `simMin += spd * 4` — except here "speed" is realized by the caller invoking `tick()` multiple times per real-time second (see Task 9's `simulate()`), not by varying the per-tick advance. This keeps `tick()` a pure function of its own inputs, independent of any UI-level speed setting.

The `599` literal in `completeJobs` is `policy.basePrice`'s default value. `completeJobs` only receives `state`, not `policy`, by design (it just resolves already-locked prices, it does not need policy to compute anything new). Since `lockedPrice` was always set as `policy.basePrice * surge` at offer time, dividing by that same constant recovers `surge`. This only breaks if a lane changes `basePrice` mid-run, which the UI never does (each lane's `basePrice` is fixed for its whole session).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/engine.test.js`
Expected: PASS, 18 tests total

- [ ] **Step 5: Commit**

```bash
git add scripts/sim/engine.js scripts/sim/__tests__/engine.test.js
git commit -m "Complete engine.js: job completion, relocation with cost, and tick pipeline"
```

---

### Task 6: metrics.js — rolling-window real-count metrics

**Files:**
- Create: `scripts/sim/metrics.js`
- Create: `scripts/sim/__tests__/metrics.test.js`

**Interfaces:**
- Consumes: nothing from the engine directly — operates on the `events`/`snapshot` shapes `tick()` already returns (decoupled by design)
- Produces: `createMetricsTracker() -> Tracker`, `recordTick(tracker, {events, snapshot})`, `computeMetrics(tracker, policy) -> Metrics` where `Metrics = {liquidity, conversion, partnerAcceptance, offerToBookingRatio, gmv, partnerEarnings, driverUtilization, revenueLoss, distribution}`

- [ ] **Step 1: Write the failing tests**

```js
// scripts/sim/__tests__/metrics.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMetricsTracker, recordTick, computeMetrics } from '../metrics.js';
import { createPolicy } from '../policy.js';

function tickOf(events, busyPartners = 0, totalPartners = 10) {
  return { events, snapshot: { busyPartners, totalPartners } };
}

test('liquidity is fulfilled over fulfilled+expired', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 600, surge: 1.0 },
    { type: 'fulfilled', zoneIdx: 0, price: 600, surge: 1.0 },
    { type: 'expired', zoneIdx: 0, price: 600, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.liquidity, 2 / 3);
});

test('liquidity defaults to 1 when no fulfilled or expired events exist yet', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.liquidity, 1);
});

test('conversion only counts requests created/expired while surge was above 1.5', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'expired', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'fulfilled', zoneIdx: 0, price: 599, surge: 1.0 } // not a surge-zone event, excluded
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.conversion, 0.5);
});

test('partnerAcceptance is restricted to surge-zone offers', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'offered', zoneIdx: 0, surge: 1.8 },
    { type: 'accepted', zoneIdx: 0, surge: 1.8 },
    { type: 'offered', zoneIdx: 0, surge: 1.0 },
    { type: 'rejected', zoneIdx: 0, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.partnerAcceptance, 1); // 1 of 1 surge-zone offer accepted
});

test('offerToBookingRatio is total offers over accepted', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'offered', zoneIdx: 0, surge: 1 },
    { type: 'offered', zoneIdx: 0, surge: 1 },
    { type: 'accepted', zoneIdx: 0, surge: 1 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.offerToBookingRatio, 2);
});

test('gmv sums fulfilled prices and partnerEarnings applies payoutRate minus relocation cost', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 1000, surge: 1.5 },
    { type: 'relocated', cost: 50 }
  ]));
  const policy = createPolicy({ payoutRate: 0.7 });
  const m = computeMetrics(t, policy);
  assert.equal(m.gmv, 1000);
  assert.equal(m.partnerEarnings, 1000 * 0.7 - 50);
});

test('driverUtilization is busy-ticks over total active-partner-ticks across the window', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([], 4, 10));
  recordTick(t, tickOf([], 6, 10));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.driverUtilization, (4 + 6) / (10 + 10));
});

test('revenueLoss sums the would-be price of expired requests', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'expired', zoneIdx: 0, price: 750, surge: 1.5 },
    { type: 'expired', zoneIdx: 0, price: 599, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.revenueLoss, 1349);
});

test('distribution buckets accepted requests by the surge multiplier they were priced at', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'accepted', zoneIdx: 0, surge: 1.0 },
    { type: 'accepted', zoneIdx: 0, surge: 1.2 },
    { type: 'accepted', zoneIdx: 0, surge: 2.5 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.distribution['1.0x'], 1);
  assert.equal(m.distribution['1.2x'], 1);
  assert.equal(m.distribution['2.2x+'], 1);
});

test('recordTick keeps only the most recent 30 ticks', () => {
  const t = createMetricsTracker();
  for (let i = 0; i < 35; i++) {
    recordTick(t, tickOf([{ type: 'fulfilled', zoneIdx: 0, price: 1, surge: 1 }]));
  }
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.gmv, 30);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/metrics.test.js`
Expected: FAIL — `Cannot find module '../metrics.js'`

- [ ] **Step 3: Write `scripts/sim/metrics.js`**

```js
// scripts/sim/metrics.js
const WINDOW = 30;

export function createMetricsTracker() {
  return { buffer: [] };
}

export function recordTick(tracker, { events, snapshot }) {
  tracker.buffer.push({ events, snapshot });
  if (tracker.buffer.length > WINDOW) tracker.buffer.shift();
}

function flatEvents(tracker) {
  return tracker.buffer.flatMap(b => b.events);
}

export function computeMetrics(tracker, policy) {
  const events = flatEvents(tracker);
  const fulfilled = events.filter(e => e.type === 'fulfilled');
  const expired = events.filter(e => e.type === 'expired');
  const offered = events.filter(e => e.type === 'offered');
  const accepted = events.filter(e => e.type === 'accepted');
  const relocated = events.filter(e => e.type === 'relocated');

  const liquidity = (fulfilled.length + expired.length) === 0
    ? 1
    : fulfilled.length / (fulfilled.length + expired.length);

  const surgeFulfilled = fulfilled.filter(e => e.surge > 1.5).length;
  const surgeExpired = expired.filter(e => e.surge > 1.5).length;
  const conversion = (surgeFulfilled + surgeExpired) === 0
    ? 1
    : surgeFulfilled / (surgeFulfilled + surgeExpired);

  const surgeOffered = offered.filter(e => e.surge > 1.5).length;
  const surgeAccepted = accepted.filter(e => e.surge > 1.5).length;
  const partnerAcceptance = surgeOffered === 0
    ? (offered.length === 0 ? 1 : accepted.length / offered.length)
    : surgeAccepted / surgeOffered;

  const offerToBookingRatio = accepted.length === 0 ? offered.length : offered.length / accepted.length;

  const gmv = fulfilled.reduce((sum, e) => sum + e.price, 0);
  const relocationCost = relocated.reduce((sum, e) => sum + e.cost, 0);
  const partnerEarnings = gmv * policy.payoutRate - relocationCost;

  const totalActive = tracker.buffer.reduce((a, b) => a + b.snapshot.totalPartners, 0);
  const totalBusy = tracker.buffer.reduce((a, b) => a + b.snapshot.busyPartners, 0);
  const driverUtilization = totalActive === 0 ? 0 : totalBusy / totalActive;

  const revenueLoss = expired.reduce((sum, e) => sum + e.price, 0);

  const distribution = { '1.0x': 0, '1.2x': 0, '1.5x': 0, '1.8x': 0, '2.2x+': 0 };
  for (const e of accepted) {
    if (e.surge <= 1.0) distribution['1.0x']++;
    else if (e.surge <= 1.2) distribution['1.2x']++;
    else if (e.surge <= 1.5) distribution['1.5x']++;
    else if (e.surge <= 1.8) distribution['1.8x']++;
    else distribution['2.2x+']++;
  }

  return {
    liquidity, conversion, partnerAcceptance, offerToBookingRatio,
    gmv, partnerEarnings, driverUtilization, revenueLoss, distribution
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/metrics.test.js`
Expected: PASS, 10 tests

- [ ] **Step 5: Commit**

```bash
git add scripts/sim/metrics.js scripts/sim/__tests__/metrics.test.js
git commit -m "Add metrics.js: real rolling-window PM metrics computed from engine events"
```

---

### Task 7: scenarios.js — named multi-effect presets

**Files:**
- Create: `scripts/sim/scenarios.js`
- Create: `scripts/sim/__tests__/scenarios.test.js`

**Interfaces:**
- Consumes: `PolicyConfig` shape from `policy.js` (read-only — returns a modified copy, never mutates)
- Produces: `SCENARIOS` (object keyed by scenario id), `applyScenario(scenarioKey, policy, simTick, scenarioStartTick) -> {policy, eventKey, demandOverride}`

- [ ] **Step 1: Write the failing tests**

```js
// scripts/sim/__tests__/scenarios.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, applyScenario } from '../scenarios.js';
import { createPolicy } from '../policy.js';

test('unknown scenario key returns the policy unchanged with no event or override', () => {
  const policy = createPolicy();
  const result = applyScenario('nope', policy, 5, 0);
  assert.equal(result.policy, policy);
  assert.equal(result.eventKey, null);
  assert.equal(result.demandOverride, null);
});

test('monsoon halves relocationStrength and sets the rain event while active', () => {
  const policy = createPolicy({ relocationStrength: 0.5 });
  const result = applyScenario('monsoon', policy, 10, 0);
  assert.equal(result.policy.relocationStrength, 0.25);
  assert.equal(result.eventKey, 'rain');
});

test('monsoon expires after its duration and stops affecting the policy', () => {
  const policy = createPolicy({ relocationStrength: 0.5 });
  const result = applyScenario('monsoon', policy, SCENARIOS.monsoon.durationTicks + 1, 0);
  assert.equal(result.policy, policy);
  assert.equal(result.eventKey, null);
});

test('concert produces a demandOverride targeting its spike zone while active, no policy change', () => {
  const policy = createPolicy();
  const result = applyScenario('concert', policy, SCENARIOS.concert.startTick + 5, SCENARIOS.concert.startTick);
  assert.equal(result.policy, policy);
  assert.equal(result.demandOverride.zoneIdx, SCENARIOS.concert.spikeZoneIdx);
  assert.equal(result.demandOverride.boost, SCENARIOS.concert.spikeBoost);
});

test('concert produces no override before it starts or after it ends', () => {
  const policy = createPolicy();
  const before = applyScenario('concert', policy, 5, 10); // simTick 5 is before scenarioStartTick 10
  assert.equal(before.demandOverride, null);
  const after = applyScenario('concert', policy, 10 + SCENARIOS.concert.durationTicks, 10);
  assert.equal(after.demandOverride, null);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/sim/__tests__/scenarios.test.js`
Expected: FAIL — `Cannot find module '../scenarios.js'`

- [ ] **Step 3: Write `scripts/sim/scenarios.js`**

```js
// scripts/sim/scenarios.js
//
// Named, multi-effect presets layered on top of the existing EV_CFG event
// system, applied identically to both Control and Treatment lanes so the
// A/B comparison stays valid. Parameters are modeled, not measured (see
// DATASETS.md) — chosen to be visually demonstrable within a short demo,
// not derived from any real monsoon/event dataset.

export const SCENARIOS = {
  monsoon: {
    label: 'Monsoon Downpour',
    eventKey: 'rain',
    relocationStrengthMultiplier: 0.5,
    durationTicks: 60
  },
  concert: {
    label: 'Midnight Concert',
    spikeZoneIdx: 10, // Yelahanka: a peripheral zone, to test relocation speed
    spikeBoost: 0.6,
    startTick: 0, // caller passes the actual start as scenarioStartTick
    durationTicks: 40
  }
};

export function applyScenario(scenarioKey, policy, simTick, scenarioStartTick) {
  const scenario = SCENARIOS[scenarioKey];
  if (!scenario) return { policy, eventKey: null, demandOverride: null };

  const elapsed = simTick - scenarioStartTick;
  if (elapsed < 0 || elapsed >= scenario.durationTicks) {
    return { policy, eventKey: null, demandOverride: null };
  }

  if (scenarioKey === 'monsoon') {
    return {
      policy: { ...policy, relocationStrength: policy.relocationStrength * scenario.relocationStrengthMultiplier },
      eventKey: scenario.eventKey,
      demandOverride: null
    };
  }

  if (scenarioKey === 'concert') {
    return {
      policy,
      eventKey: null,
      demandOverride: { zoneIdx: scenario.spikeZoneIdx, boost: scenario.spikeBoost }
    };
  }

  return { policy, eventKey: null, demandOverride: null };
}
```

Note the `concert` test calls `applyScenario('concert', policy, SCENARIOS.concert.startTick + 5, SCENARIOS.concert.startTick)` — since `SCENARIOS.concert.startTick` is `0` and the caller always supplies the real start via `scenarioStartTick`, this is consistent: the object's `startTick` field is unused by `applyScenario` (the function takes the actual start as a parameter instead) and exists only as a documented default for the UI to display.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/sim/__tests__/scenarios.test.js`
Expected: PASS, 5 tests

- [ ] **Step 5: Commit**

```bash
git add scripts/sim/scenarios.js scripts/sim/__tests__/scenarios.test.js
git commit -m "Add scenarios.js: Monsoon Downpour and Midnight Concert presets"
```

---

### Task 8: ui/render.js — DOM rendering for one city panel

**Files:**
- Create: `ui/render.js`

**Interfaces:**
- Consumes: `TILE_COLORS` from `scripts/sim/zones-data.js`
- Produces: `tileColorFor(surge) -> {max,bg,txt,sub}`, `renderZoneGrid(containerEl, state, zoneSurgeFn, selectedIdx)`, `renderMetrics(root, prefix, metrics)`

This is DOM rendering code, not pure simulation logic — there is no headless DOM available without adding a dependency (e.g. jsdom), which the Global Constraints rule out. It is verified visually in Task 11, not via `node --test`. Keep it small and side-effect-isolated (only touches the elements it's explicitly given) so that visual verification stays easy to reason about.

- [ ] **Step 1: Write `ui/render.js`**

```js
// ui/render.js
import { TILE_COLORS } from '../scripts/sim/zones-data.js';

export function tileColorFor(surge) {
  return TILE_COLORS.find(c => surge <= c.max);
}

export function renderZoneGrid(containerEl, state, zoneSurgeFn, selectedIdx) {
  containerEl.innerHTML = '';
  state.zones.forEach((zone, zi) => {
    const surge = zoneSurgeFn(zi);
    const c = tileColorFor(surge);
    const partnerCount = state.partners.filter(p => p.zoneIdx === zi).length;
    const queuedCount = state.requests.filter(r => r.zoneIdx === zi && r.status === 'queued').length;
    const div = document.createElement('div');
    div.className = 'tile' + (selectedIdx === zi ? ' sel' : '');
    div.style.background = c.bg;
    div.style.borderColor = selectedIdx === zi ? 'var(--accent2)' : 'transparent';
    div.dataset.zoneIdx = String(zi);
    const dots = Array.from({ length: Math.min(partnerCount, 8) }, () => '<div class="pd"></div>').join('');
    div.innerHTML = `<div class="tz" style="color:${c.sub}">${zone.name}</div><div class="ts" style="color:${c.txt}">${surge.toFixed(1)}x</div><div class="tr" style="color:${c.sub}">${queuedCount} req</div><div class="tdots">${dots}</div>`;
    containerEl.appendChild(div);
  });
}

export function renderMetrics(root, prefix, metrics) {
  const set = (id, txt) => {
    const el = root.querySelector('#' + prefix + id);
    if (el) el.textContent = txt;
  };
  set('m-liq', Math.round(metrics.liquidity * 100) + '%');
  set('m-conv', Math.round(metrics.conversion * 100) + '%');
  set('m-acc', Math.round(metrics.partnerAcceptance * 100) + '%');
  set('m-gmv', '₹' + Math.round(metrics.gmv).toLocaleString('en-IN'));
  set('m-earn', '₹' + Math.round(metrics.partnerEarnings).toLocaleString('en-IN'));
  set('m-util', Math.round(metrics.driverUtilization * 100) + '%');
  set('m-otb', metrics.offerToBookingRatio.toFixed(2) + 'x');
  set('m-loss', '₹' + Math.round(metrics.revenueLoss).toLocaleString('en-IN'));
}
```

(`₹` is the Rupee sign, written as an escape so it round-trips cleanly through this plan document regardless of editor encoding — write it as a literal ₹ character in the actual file.)

- [ ] **Step 2: Commit**

```bash
git add ui/render.js
git commit -m "Add ui/render.js: zone grid and metrics DOM rendering for one city panel"
```

---

### Task 9: ui/app.js — wire two CityEngine lanes, controls, snapshot/compare

**Files:**
- Create: `ui/app.js`

**Interfaces:**
- Consumes: `ZONES` from `zones-data.js`; `createPolicy` from `policy.js`; `createInitialState`, `tick`, `zoneSurge` from `engine.js`; `createRng` from `rng.js`; `createMetricsTracker`, `recordTick`, `computeMetrics` from `metrics.js`; `applyScenario` from `scenarios.js`; `renderZoneGrid`, `renderMetrics` from `render.js`
- Produces: module side effect only — wires `index.html`'s DOM elements (ids listed in Task 10) to two simulation lanes and starts the tick loop. No exports needed; this is the entrypoint.

This task assumes Task 10's `index.html` element ids exist exactly as named below — implement Task 10 immediately after this one and verify together in Task 11, since `app.js` will throw on a missing element until the markup is in place.

- [ ] **Step 1: Write `ui/app.js`**

```js
// ui/app.js
import { ZONES } from '../scripts/sim/zones-data.js';
import { createPolicy } from '../scripts/sim/policy.js';
import { createInitialState, tick, zoneSurge } from '../scripts/sim/engine.js';
import { createRng } from '../scripts/sim/rng.js';
import { createMetricsTracker, recordTick, computeMetrics } from '../scripts/sim/metrics.js';
import { applyScenario } from '../scripts/sim/scenarios.js';
import { renderZoneGrid, renderMetrics } from './render.js';

const PARTNERS_PER_ZONE = ZONES.map(z => Math.max(2, Math.round(z.pop * 10 + 2)));

function makeLane(prefix, policyOverrides) {
  return {
    prefix,
    policy: createPolicy(policyOverrides),
    state: createInitialState(ZONES, PARTNERS_PER_ZONE),
    rng: createRng(42),
    metrics: createMetricsTracker(),
    selected: null
  };
}

const lanes = {
  control: makeLane('ctrl-', { flatPricing: true }),
  treatment: makeLane('treat-', { flatPricing: false })
};

let activeSvc = 'all';
let activeEventKey = null;
let activeScenario = null;
let scenarioStartTick = 0;
let playing = true;
let speed = 2;

function stepLane(lane) {
  let policy = lane.policy;
  let eventKey = activeEventKey;
  let demandOverride = null;

  if (activeScenario) {
    const applied = applyScenario(activeScenario, lane.policy, lane.state.tick, scenarioStartTick);
    policy = applied.policy;
    if (applied.eventKey) eventKey = applied.eventKey;
    demandOverride = applied.demandOverride;
  }

  const result = tick(lane.state, policy, activeSvc, eventKey, lane.rng, demandOverride);
  lane.state = result.state;
  recordTick(lane.metrics, { events: result.events, snapshot: result.snapshot });
}

function renderLane(lane) {
  const surgeFn = zi => zoneSurge(lane.state, zi, lane.policy);
  const grid = document.getElementById(lane.prefix + 'cityGrid');
  renderZoneGrid(grid, lane.state, surgeFn, lane.selected);
  const metrics = computeMetrics(lane.metrics, lane.policy);
  renderMetrics(document, lane.prefix, metrics);
}

function renderClock() {
  const simMin = lanes.control.state.simMin; // both lanes tick in lockstep, so either is fine
  const h = Math.floor(simMin / 60) % 24;
  const m = simMin % 60;
  const ap = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 || 12;
  document.getElementById('simTime').textContent = `${hh}:${String(m).padStart(2, '0')} ${ap}`;
}

function simulate() {
  for (let i = 0; i < speed; i++) {
    stepLane(lanes.control);
    stepLane(lanes.treatment);
  }
  renderClock();
  renderLane(lanes.control);
  renderLane(lanes.treatment);
}

document.getElementById('ppBtn').addEventListener('click', () => {
  playing = !playing;
  document.getElementById('ppBtn').textContent = playing ? '⏸ Pause' : '▶ Resume';
});

document.getElementById('speedRange').addEventListener('input', e => {
  speed = +e.target.value;
  document.getElementById('spdLbl').textContent = speed + 'x';
});

document.getElementById('scenarioSelect').addEventListener('change', e => {
  activeScenario = e.target.value || null;
  scenarioStartTick = lanes.control.state.tick;
});

function bindPolicyControls(prefix, lane) {
  document.getElementById(prefix + 'surgeCap').addEventListener('input', e => {
    lane.policy = { ...lane.policy, surgeCap: +e.target.value };
  });
  document.getElementById(prefix + 'thresholdScale').addEventListener('input', e => {
    lane.policy = { ...lane.policy, thresholdScale: +e.target.value };
  });
  document.getElementById(prefix + 'relocationStrength').addEventListener('input', e => {
    lane.policy = { ...lane.policy, relocationStrength: +e.target.value };
  });
  document.getElementById(prefix + 'flatPricing').addEventListener('change', e => {
    lane.policy = { ...lane.policy, flatPricing: e.target.checked };
  });
}
bindPolicyControls('ctrl-', lanes.control);
bindPolicyControls('treat-', lanes.treatment);

document.querySelectorAll('.stab').forEach(btn => {
  btn.addEventListener('click', () => {
    activeSvc = btn.dataset.svc;
    document.querySelectorAll('.stab').forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
  });
});

document.querySelectorAll('.ebtn[data-event]').forEach(btn => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.event;
    if (activeEventKey === key) {
      activeEventKey = null;
      btn.classList.remove('on');
    } else {
      activeEventKey = key;
      document.querySelectorAll('.ebtn[data-event]').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
    }
  });
});

document.getElementById('snapshotBtn').addEventListener('click', () => {
  const c = computeMetrics(lanes.control.metrics, lanes.control.policy);
  const t = computeMetrics(lanes.treatment.metrics, lanes.treatment.policy);
  const pct = (a, b) => (b === 0 ? 'n/a' : (((a - b) / Math.abs(b)) * 100).toFixed(0) + '%');
  document.getElementById('compareCard').innerHTML = `
    <div class="drow"><span class="dk">GMV</span><span class="dv">Control ₹${Math.round(c.gmv)} vs Treatment ₹${Math.round(t.gmv)} (${pct(t.gmv, c.gmv)})</span></div>
    <div class="drow"><span class="dk">Liquidity</span><span class="dv">${Math.round(c.liquidity * 100)}% vs ${Math.round(t.liquidity * 100)}%</span></div>
    <div class="drow"><span class="dk">Conversion</span><span class="dv">${Math.round(c.conversion * 100)}% vs ${Math.round(t.conversion * 100)}%</span></div>
    <div class="drow"><span class="dk">Partner acceptance</span><span class="dv">${Math.round(c.partnerAcceptance * 100)}% vs ${Math.round(t.partnerAcceptance * 100)}%</span></div>
    <div class="drow"><span class="dk">Partner earnings (modeled)</span><span class="dv">₹${Math.round(c.partnerEarnings)} vs ₹${Math.round(t.partnerEarnings)}</span></div>
  `;
});

renderClock();
renderLane(lanes.control);
renderLane(lanes.treatment);
setInterval(() => { if (playing) simulate(); }, 1000);
```

(As in Task 8, `⏸`/`▶`/`₹` are escapes for ⏸ / ▶ / ₹ — write the literal characters in the actual file, matching the existing button glyphs in `index.html`.)

- [ ] **Step 2: Commit**

```bash
git add ui/app.js
git commit -m "Add ui/app.js: wire two CityEngine lanes, policy controls, snapshot/compare"
```

---

### Task 10: index.html — two-lane markup

**Files:**
- Modify: `index.html` (full rewrite of `<body>` markup and the embedded `<script>` removed in favor of `<script type="module" src="ui/app.js">`; `<style>` keeps almost everything, with additions noted below)

**Interfaces:**
- Consumes: every DOM id `ui/app.js` (Task 9) and `ui/render.js` (Task 8) reference: `ppBtn`, `speedRange`, `spdLbl`, `scenarioSelect`, `snapshotBtn`, `compareCard`, `simTime`, `.stab[data-svc]`, `.ebtn[data-event]`, and per-lane (`ctrl-`/`treat-` prefixed) `cityGrid`, `surgeCap`, `thresholdScale`, `relocationStrength`, `flatPricing`, `m-liq`, `m-conv`, `m-acc`, `m-otb`, `m-gmv`, `m-earn`, `m-util`, `m-loss`.

**Deliberate scope cuts from the previous single-lane version** (flagging these explicitly rather than silently dropping them):
- The Chart.js time-series demand/surge chart is removed in this pass — two lanes side by side don't have room for two charts without a much taller layout, and the per-tick metric cards already surface the same signal in real time. The `<script src=".../chart.umd.js">` tag is removed since nothing uses it anymore.
- Click-to-inspect zone detail and the auto-generated "PM insights" text panel are removed — the new real metrics (especially Snapshot & Compare) supersede the narrative purpose they served, and re-implementing both per lane would meaningfully grow this task. Zone tiles are now display-only.
- Per-metric description sub-text (e.g. "↑ Healthy balance") is dropped — just the numeric values render. Can be added back in a follow-up pass if the demo feels too bare.

- [ ] **Step 1: Replace `index.html` entirely with the following**

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Urban Company — Surge Pricing Decision Simulator</title>
<link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #0d0f12;
    --surface: #13161b;
    --surface2: #1a1e25;
    --border: rgba(255,255,255,0.07);
    --border2: rgba(255,255,255,0.13);
    --text: #e8eaf0;
    --text2: #8b90a0;
    --text3: #555b6a;
    --accent: #00c896;
    --accent2: #0095ff;
    --warn: #ffb300;
    --danger: #ff5252;
    --radius: 10px;
    --radius-sm: 6px;
  }
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'DM Sans', sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    font-size: 14px;
    line-height: 1.5;
  }

  .nav {
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 28px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
    position: sticky; top: 0; z-index: 100;
  }
  .nav-brand { display: flex; align-items: center; gap: 10px; }
  .nav-logo {
    width: 30px; height: 30px; border-radius: 8px;
    background: linear-gradient(135deg, #00c896, #0095ff);
    display: flex; align-items: center; justify-content: center;
    font-weight: 600; font-size: 13px; color: #fff;
  }
  .nav-name { font-size: 14px; font-weight: 500; color: var(--text); }
  .nav-name span { color: var(--text2); font-weight: 400; }
  .nav-right { display: flex; align-items: center; gap: 12px; }
  .live-pill {
    display: flex; align-items: center; gap: 6px;
    font-family: 'DM Mono', monospace; font-size: 11px;
    padding: 4px 10px; border-radius: 20px;
    background: rgba(0,200,150,0.1); color: var(--accent);
    border: 1px solid rgba(0,200,150,0.2);
  }
  .live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); animation: blink 1.4s infinite; }
  @keyframes blink { 0%,100%{opacity:1;} 50%{opacity:0.15;} }
  .sim-clock {
    font-family: 'DM Mono', monospace; font-size: 12px;
    color: var(--text2); padding: 4px 12px;
    background: var(--surface2); border-radius: var(--radius-sm);
    border: 1px solid var(--border);
  }

  .wrapper { max-width: 1320px; margin: 0 auto; padding: 20px 24px; }

  .controls {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    margin-bottom: 16px; padding: 12px 16px;
    background: var(--surface); border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .ctrl-btn {
    font-family: 'DM Sans', sans-serif; font-size: 12px;
    padding: 6px 14px; border-radius: var(--radius-sm);
    cursor: pointer; border: 1px solid var(--border2);
    background: var(--surface2); color: var(--text);
    transition: background 0.15s, border-color 0.15s;
  }
  .ctrl-btn:hover { background: rgba(255,255,255,0.07); }
  .ctrl-sep { width: 1px; height: 20px; background: var(--border2); }
  .speed-row { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text2); }
  .scenario-row { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text2); }
  select.ctrl-select {
    font-family: 'DM Sans', sans-serif; font-size: 12px;
    padding: 6px 10px; border-radius: var(--radius-sm);
    background: var(--surface2); color: var(--text); border: 1px solid var(--border2);
  }
  input[type=range] {
    -webkit-appearance: none; appearance: none;
    width: 80px; height: 3px; border-radius: 2px;
    background: var(--border2); cursor: pointer; outline: none;
  }
  input[type=range]::-webkit-slider-thumb {
    -webkit-appearance: none; width: 14px; height: 14px;
    border-radius: 50%; background: var(--accent); cursor: pointer;
  }
  .spd-lbl { font-family: 'DM Mono', monospace; font-size: 11px; color: var(--accent); min-width: 24px; }

  .svc-row { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }
  .stab {
    font-size: 12px; padding: 5px 14px; border-radius: 20px;
    cursor: pointer; border: 1px solid var(--border2);
    background: transparent; color: var(--text2);
    transition: all 0.15s; font-family: 'DM Sans', sans-serif;
  }
  .stab:hover { color: var(--text); border-color: rgba(255,255,255,0.25); }
  .stab.on { background: rgba(0,200,150,0.12); border-color: var(--accent); color: var(--accent); }

  .events-block { margin-bottom: 14px; }
  .ev-label { font-size: 11px; color: var(--text2); margin-bottom: 7px; text-transform: uppercase; letter-spacing: 0.06em; }
  .ev-row { display: flex; gap: 7px; flex-wrap: wrap; }
  .ebtn {
    font-family: 'DM Sans', sans-serif; font-size: 12px;
    padding: 6px 13px; border-radius: var(--radius-sm);
    cursor: pointer; border: 1px solid var(--border2);
    background: var(--surface2); color: var(--text2);
    transition: all 0.15s;
  }
  .ebtn:hover { color: var(--text); border-color: rgba(255,255,255,0.25); }
  .ebtn.on { background: rgba(255,179,0,0.12); border-color: var(--warn); color: var(--warn); }

  .lane-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
  .lane-panel { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 14px; }
  .lane-title { font-size: 12px; font-weight: 600; margin-bottom: 10px; }
  .lane-title.control { color: var(--accent2); }
  .lane-title.treatment { color: var(--accent); }

  .policy-panel { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; padding: 10px; background: var(--surface2); border-radius: var(--radius-sm); }
  .policy-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--text2); }
  .policy-row input[type=range] { width: 110px; }
  .policy-row input[type=checkbox] { width: 14px; height: 14px; }
  .modeled-tag { font-size: 9px; color: var(--text3); border: 1px solid var(--border2); border-radius: 8px; padding: 1px 6px; margin-left: 4px; }

  .zone-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px; }
  .tile {
    border-radius: var(--radius); padding: 12px;
    border: 1.5px solid transparent;
    min-height: 100px; position: relative; overflow: hidden;
  }
  .tz { font-size: 10px; font-weight: 500; margin-bottom: 4px; opacity: 0.8; }
  .ts { font-size: 20px; font-weight: 600; font-family: 'DM Mono', monospace; line-height: 1; }
  .tr { font-size: 10px; margin-top: 3px; opacity: 0.75; }
  .tdots { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 6px; }
  .pd { width: 5px; height: 5px; border-radius: 50%; background: rgba(255,255,255,0.5); }

  .sec-label { font-size: 10px; color: var(--text3); text-transform: uppercase; letter-spacing: 0.07em; margin: 10px 0 6px; }
  .mcard {
    background: var(--surface2); border-radius: var(--radius);
    padding: 8px 12px; border: 1px solid var(--border);
    margin-bottom: 6px;
  }
  .ml { font-size: 10px; color: var(--text2); margin-bottom: 2px; }
  .mv { font-size: 18px; font-weight: 600; font-family: 'DM Mono', monospace; color: var(--text); }

  .compare-card { background: var(--surface2); border-radius: var(--radius); padding: 10px 13px; border: 1px solid var(--border); margin-top: 8px; }
  .drow {
    display: flex; justify-content: space-between;
    padding: 4px 0; border-bottom: 1px solid var(--border); font-size: 11px;
  }
  .drow:last-child { border-bottom: none; }
  .dk { color: var(--text2); }
  .dv { font-weight: 500; font-family: 'DM Mono', monospace; color: var(--text); }

  .source-note {
    font-size: 10px; color: var(--text3); margin-top: 8px;
    font-family: 'DM Mono', monospace; line-height: 1.6;
    padding: 8px 12px; background: var(--surface);
    border-radius: var(--radius-sm); border: 1px solid var(--border);
  }

  .footer {
    text-align: center; padding: 24px;
    font-size: 11px; color: var(--text3);
    border-top: 1px solid var(--border); margin-top: 24px;
    font-family: 'DM Mono', monospace;
  }
  .footer a { color: var(--text2); text-decoration: none; }
  .footer a:hover { color: var(--accent); }

  @media (max-width: 900px) {
    .lane-grid { grid-template-columns: 1fr; }
    .zone-grid { grid-template-columns: repeat(3, 1fr); }
    .wrapper { padding: 12px 14px; }
  }
  @media (max-width: 500px) {
    .zone-grid { grid-template-columns: repeat(2, 1fr); }
  }
</style>
</head>
<body>

<nav class="nav">
  <div class="nav-brand">
    <div class="nav-logo">UC</div>
    <div class="nav-name">Surge Engine <span>/ Decision simulator — Control vs Treatment</span></div>
  </div>
  <div class="nav-right">
    <div class="live-pill"><div class="live-dot"></div>Live simulation</div>
    <div class="sim-clock" id="simTime">09:00 AM</div>
  </div>
</nav>

<div class="wrapper">

  <div class="controls">
    <button class="ctrl-btn" id="ppBtn">⏸ Pause</button>
    <div class="ctrl-sep"></div>
    <div class="speed-row">
      Simulation speed
      <input type="range" id="speedRange" min="1" max="5" value="2" step="1">
      <span class="spd-lbl" id="spdLbl">2x</span>
    </div>
    <div class="ctrl-sep"></div>
    <div class="scenario-row">
      Scenario
      <select id="scenarioSelect" class="ctrl-select">
        <option value="">None</option>
        <option value="monsoon">Monsoon Downpour</option>
        <option value="concert">Midnight Concert</option>
      </select>
    </div>
    <div class="ctrl-sep"></div>
    <button class="ctrl-btn" id="snapshotBtn">Snapshot &amp; Compare</button>
  </div>

  <div class="svc-row">
    <div class="stab on" data-svc="all">All services</div>
    <div class="stab" data-svc="ac">AC repair</div>
    <div class="stab" data-svc="plumbing">Plumbing</div>
    <div class="stab" data-svc="cleaning">Home cleaning</div>
    <div class="stab" data-svc="electrical">Electrical</div>
  </div>

  <div class="events-block">
    <div class="ev-label">Demand events (applies to both lanes)</div>
    <div class="ev-row">
      <button class="ebtn" data-event="heat">☀ Heatwave (AC)</button>
      <button class="ebtn" data-event="rain">⛈ Heavy rain (plumbing)</button>
      <button class="ebtn" data-event="festival">✦ Festival (cleaning)</button>
      <button class="ebtn" data-event="eve">↑ Evening rush</button>
    </div>
  </div>

  <div class="lane-grid">

    <div class="lane-panel">
      <div class="lane-title control">● CONTROL — flat pricing</div>
      <div class="policy-panel">
        <div class="policy-row"><span>Flat pricing <span class="modeled-tag">modeled</span></span><input type="checkbox" id="ctrl-flatPricing" checked></div>
        <div class="policy-row"><span>Surge cap</span><input type="range" id="ctrl-surgeCap" min="1.5" max="3.0" step="0.1" value="3.0"></div>
        <div class="policy-row"><span>Threshold sensitivity</span><input type="range" id="ctrl-thresholdScale" min="0.7" max="1.3" step="0.05" value="1.0"></div>
        <div class="policy-row"><span>Relocation strength <span class="modeled-tag">modeled</span></span><input type="range" id="ctrl-relocationStrength" min="0" max="1" step="0.05" value="0.5"></div>
      </div>
      <div class="zone-grid" id="ctrl-cityGrid"></div>
      <div class="sec-label">Market metrics</div>
      <div class="mcard"><div class="ml">Liquidity</div><div class="mv" id="ctrl-m-liq">—</div></div>
      <div class="mcard"><div class="ml">Conversion (surge zones)</div><div class="mv" id="ctrl-m-conv">—</div></div>
      <div class="mcard"><div class="ml">Partner acceptance (surge zones)</div><div class="mv" id="ctrl-m-acc">—</div></div>
      <div class="mcard"><div class="ml">Offer-to-booking ratio</div><div class="mv" id="ctrl-m-otb">—</div></div>
      <div class="mcard"><div class="ml">GMV (window) <span class="modeled-tag">modeled price</span></div><div class="mv" id="ctrl-m-gmv">—</div></div>
      <div class="mcard"><div class="ml">Partner earnings <span class="modeled-tag">modeled</span></div><div class="mv" id="ctrl-m-earn">—</div></div>
      <div class="mcard"><div class="ml">Driver utilization</div><div class="mv" id="ctrl-m-util">—</div></div>
      <div class="mcard"><div class="ml">Unfulfilled demand revenue loss</div><div class="mv" id="ctrl-m-loss">—</div></div>
    </div>

    <div class="lane-panel">
      <div class="lane-title treatment">● TREATMENT — surge pricing</div>
      <div class="policy-panel">
        <div class="policy-row"><span>Flat pricing <span class="modeled-tag">modeled</span></span><input type="checkbox" id="treat-flatPricing"></div>
        <div class="policy-row"><span>Surge cap</span><input type="range" id="treat-surgeCap" min="1.5" max="3.0" step="0.1" value="3.0"></div>
        <div class="policy-row"><span>Threshold sensitivity</span><input type="range" id="treat-thresholdScale" min="0.7" max="1.3" step="0.05" value="1.0"></div>
        <div class="policy-row"><span>Relocation strength <span class="modeled-tag">modeled</span></span><input type="range" id="treat-relocationStrength" min="0" max="1" step="0.05" value="0.5"></div>
      </div>
      <div class="zone-grid" id="treat-cityGrid"></div>
      <div class="sec-label">Market metrics</div>
      <div class="mcard"><div class="ml">Liquidity</div><div class="mv" id="treat-m-liq">—</div></div>
      <div class="mcard"><div class="ml">Conversion (surge zones)</div><div class="mv" id="treat-m-conv">—</div></div>
      <div class="mcard"><div class="ml">Partner acceptance (surge zones)</div><div class="mv" id="treat-m-acc">—</div></div>
      <div class="mcard"><div class="ml">Offer-to-booking ratio</div><div class="mv" id="treat-m-otb">—</div></div>
      <div class="mcard"><div class="ml">GMV (window) <span class="modeled-tag">modeled price</span></div><div class="mv" id="treat-m-gmv">—</div></div>
      <div class="mcard"><div class="ml">Partner earnings <span class="modeled-tag">modeled</span></div><div class="mv" id="treat-m-earn">—</div></div>
      <div class="mcard"><div class="ml">Driver utilization</div><div class="mv" id="treat-m-util">—</div></div>
      <div class="mcard"><div class="ml">Unfulfilled demand revenue loss</div><div class="mv" id="treat-m-loss">—</div></div>
    </div>

  </div>

  <div class="sec-label">Snapshot &amp; Compare</div>
  <div class="compare-card" id="compareCard">
    <div style="font-size:11px;color:var(--text3)">Click "Snapshot &amp; Compare" above to freeze both lanes' current metrics side by side.</div>
  </div>

  <div class="source-note">
    Temporal baseline · Uber Movement Bangalore 2018 Q1-Q4 hourly aggregate, real data (see DATASETS.md)<br>
    Zone population weight · Census of India 2011 BBMP ward population, real data, ward-mapped (see DATASETS.md)<br>
    Zone income/affluence weight, accept-probability curve, expiry window, service duration, partner payout rate, relocation cost, base price · modeled, not measured (see DATASETS.md)
  </div>

</div>

<div class="footer">
  Built as a portfolio project · Urban Company Bangalore market simulator ·
  Data: <a href="https://movement.uber.com" target="_blank">Uber Movement</a> ·
  <a href="https://censusindia.gov.in" target="_blank">Census of India 2011</a> ·
  <a href="README.md" target="_blank">README</a> ·
  <a href="DATASETS.md" target="_blank">Datasets</a>
</div>

<script type="module" src="ui/app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Commit**

```bash
git add index.html
git commit -m "Rewrite index.html as a two-lane Control vs Treatment decision simulator"
```

---

### Task 11: Manual browser verification

**Files:** none (verification only)

This is the step where numeric constants in `policy.js` (`spawnRate`, `maxWaitTicks`, `serviceDurationTicks`, `acceptBaseProb`, `acceptSurgeBonus`) get sanity-checked visually — the design doc flagged this as a real risk: defaults were chosen to be plausible, not verified to produce a non-degenerate demo (liquidity stuck at 0% or 100%, surge that never triggers, etc).

- [ ] **Step 1: Open the page and check for console errors**

Use the chrome-devtools MCP tools (or any browser): navigate to `file:///<repo-path>/index.html`, then check the console.
Expected: no errors. If you see `Failed to load module script` or similar, check that every `import` path in `scripts/sim/*.js` and `ui/*.js` is a relative path ending in `.js` (ES modules require the extension, unlike Node's CommonJS `require`).

- [ ] **Step 2: Verify both lanes render and tick**

Expected: 12 zone tiles in each of the two side-by-side panels, a clock advancing in the nav bar, and metric cards updating roughly once per second (at the default 2x speed, twice per `setInterval` tick).

- [ ] **Step 3: Verify Control and Treatment diverge visibly**

With the default Control = flat pricing / Treatment = surge, let the simulation run for ~30-60 seconds. Expected: Treatment's zone tiles show surge colors (amber/red) during high-demand hours while Control's stay green (1.0x, since `flatPricing: true` forces it); Treatment's liquidity should track noticeably higher than Control's once both have enough ticks in their rolling window, since the matching/incentive mechanic is what's supposed to clear demand.

- [ ] **Step 4: Tune defaults if the demo looks degenerate**

If liquidity pins at 0% or 100% in both lanes, or surge never goes above 1.0x in Treatment, adjust `policy.js` defaults — most likely culprits, in order of likelihood: `spawnRate` too high relative to partner counts (floods every zone with unfulfillable demand), `maxWaitTicks` too short (everything expires before a partner can reach it), or `acceptBaseProb`/`acceptSurgeBonus` miscalibrated (offers never get accepted). Re-run `npm test` after any `policy.js` change to confirm the unit tests' relative assertions (e.g. "lower cap → lower GMV") still hold — they're written as inequalities specifically so reasonable constant tuning doesn't break them.

- [ ] **Step 5: Exercise the controls**

Click the surge cap / threshold sensitivity / relocation strength sliders and the flat-pricing checkbox on both lanes; click each scenario; click each demand event button; click Snapshot & Compare. Expected: no console errors, metric cards update in response, and the compare card renders five comparison rows.

- [ ] **Step 6: Take a screenshot for the record**

Use the chrome-devtools MCP `take_screenshot` tool (or your browser's own screenshot) once the simulation has run long enough to show non-trivial metrics in both lanes. Save it — Task 12 references it.

---

### Task 12: Update docs to describe the new engine, commit everything

**Files:**
- Modify: `README.md`
- Modify: `DATASETS.md`
- Modify: `.gitignore` (no change expected, verify `data/raw/` still the only ignored path — `node_modules` is irrelevant since there are no dependencies)

**Interfaces:** none — documentation only

- [ ] **Step 1: Update `README.md`'s "How to Run" section**

Add a short paragraph after the existing "How to Run" code block:

```markdown
## Decision Simulator

`index.html` now runs two simulation lanes side by side — Control (flat pricing) and
Treatment (surge pricing) — each a real per-request/per-partner lifecycle simulation
(see `scripts/sim/engine.js`), not a formula. Adjust each lane's surge cap, threshold
sensitivity, relocation strength, and flat-pricing toggle independently, then use
"Snapshot & Compare" to freeze both lanes' metrics side by side. Engine logic is unit
tested headlessly via `npm test` (Node's built-in test runner, zero dependencies).

Metrics not explicitly marked "modeled" in the dashboard are computed from literal
event counts (offers, acceptances, fulfillments, expirations) over a rolling 30-tick
window — see `docs/superpowers/specs/2026-06-18-decision-simulator-design.md` for the
full metric definitions and which inputs are real data vs. designed assumptions.
```

- [ ] **Step 2: Update `README.md`'s Project Structure block**

Replace the existing tree with:

```markdown
## Project Structure

```
/
├── index.html                  # Markup + module entrypoint
├── package.json                 # type:module, npm test script (no dependencies)
├── README.md
├── DATASETS.md
├── CASE_STUDY.md
├── data/
│   ├── raw/                     # Downloaded source CSVs (gitignored)
│   └── processed/                # uber_hourly.json, zone_population.json
├── scripts/
│   ├── build_uber_hourly.js      # Layer 1 data pipeline (unchanged)
│   ├── build_zone_population.js  # Layer 2 data pipeline (unchanged)
│   └── sim/
│       ├── zones-data.js          # Layer 1/2 real data + demand calculation
│       ├── rng.js                  # seeded PRNG for deterministic tests
│       ├── entities.js              # Request/Partner factories
│       ├── policy.js                 # PolicyConfig, surge formula, modeled constants
│       ├── engine.js                  # CityEngine tick() pipeline
│       ├── metrics.js                  # rolling-window real-count PM metrics
│       ├── scenarios.js                 # Monsoon Downpour / Midnight Concert presets
│       └── __tests__/                    # node --test unit tests
└── ui/
    ├── render.js                  # DOM rendering for one lane
    └── app.js                      # wires two lanes, controls, snapshot/compare
```
```

- [ ] **Step 3: Update `DATASETS.md`'s attribution section to flag the new modeled-assumption surface**

Add this paragraph at the end of `DATASETS.md`, before the final "Attribution" block:

```markdown
## Marketplace mechanics (decision simulator) — modeled, not measured

The decision simulator's request/partner lifecycle (accept-probability vs. surge curve,
request expiry window, service duration, partner payout rate, relocation cost, base
price ₹599) are designed model parameters, not sourced from any dataset — no public
data on Urban Company's actual matching mechanics, commission structure, or partner
behavior exists. These are functionally the same kind of assumption as the original
surge-multiplier thresholds (also designed, not data-derived), now made explicit and
labeled "modeled" directly in the dashboard UI rather than implied to be measured.
```

- [ ] **Step 4: Commit**

```bash
git add README.md DATASETS.md
git commit -m "Document the decision simulator engine and update project structure"
```

---

## Self-Review Notes

- **Spec coverage:** multi-hop matching (Task 4), relocation cost (Task 5), all 9 metrics including offer-to-booking ratio/driver utilization/revenue loss/distribution (Task 6), scenario player (Task 7, wired in Task 9), two-lane A/B with shared-seed-stream-equivalent setup (Task 9 — note: both lanes use `createRng(42)` independently rather than a single shared stream offset as the spec's prose suggested; this is the simpler and actually more correct reading, since a single shared stream consumed by two lanes calling `tick()` different numbers of times would desync — each lane gets its own seed-42 stream so they see equivalent, not literally identical, randomness, which is sufficient for a fair comparison since both start from the same policy-driven divergence point). Phase 2 (supply churn) intentionally has no task here — out of scope per the spec, future work.
- **Placeholder scan:** none found — every step has complete code.
- **Type consistency:** `tick()`'s return shape `{state, events, snapshot}` is used identically in Task 5's tests, Task 6's `recordTick`, and Task 9's `stepLane`. `Metrics` field names (`liquidity`, `conversion`, `partnerAcceptance`, `offerToBookingRatio`, `gmv`, `partnerEarnings`, `driverUtilization`, `revenueLoss`, `distribution`) match between `metrics.js` (Task 6) and `render.js`/`app.js` (Tasks 8-9) consumption.
- **Scope check:** 12 tasks, each independently testable/committable. Tasks 1-7 are pure-function engine work with full TDD cycles; Tasks 8-10 are DOM/markup work verified visually in Task 11; Task 12 is documentation. This is large for one plan but was deliberately kept as one sequenced unit per the spec's own decomposition (Phase 2 churn excluded).

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-18-decision-simulator.md`. Two execution options:

1. **Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration
2. **Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints

Which approach?

---
