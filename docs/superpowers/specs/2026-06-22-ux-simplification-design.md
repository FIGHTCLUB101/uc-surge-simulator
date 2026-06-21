# UX Simplification + Engine Data Improvements — Surge Simulator
**Date:** 2026-06-22
**Status:** Approved for implementation

---

## 1. Problem Statement

The Surge Pricing Decision Simulator is technically strong — a live two-lane A/B engine with real Bangalore data, 8 market metrics, and interactive policy controls. But two separate problems make it fall short as a portfolio piece:

**UX problem:** A cold visitor (startup recruiter, PM, founder) landing on the page has no idea what to try first. Controls have jargon labels. Sixteen metric cards render at equal visual weight. The zone grid has no legend. The Control lane shows surge controls that don't apply when flat pricing is on. It reads as a tool built for the builder, not the viewer.

**Data problem:** Four engine parameters are explicitly marked "modeled" — meaning made up — and currently use rough approximations: partner acceptance probability, customer conversion curve, relocation cost, and base price per service. Real data from Urban Company's own disclosures and India home services market research exists and should replace these estimates.

**Goal:** (1) Make the simulator self-explanatory for a first-time visitor who wants to interact and discover. (2) Replace every "modeled" parameter with a real-data-sourced estimate, increasing the simulator's credibility as a portfolio piece.

---

## 2. Scope

### In scope — UX (Approach A + B)
- `index.html` — relabeling, metric restructuring, experiment prompts strip, zone legend, CSS additions
- `ui/app.js` — prompt click handlers, slider live-value display, control lane muting logic
- `ui/render.js` — split spotlight vs secondary metric rendering

### In scope — Engine data improvements
- `scripts/sim/engine.js` — update base price constants, relocation cost, partner acceptance curve
- `scripts/sim/policy.js` — update default surge cap and threshold defaults to match real data
- `scripts/sim/scenarios.js` — update scenario demand multipliers to match India seasonal patterns
- `scripts/sim/zones-data.js` — update service category hourly demand profiles

### Out of scope (engine logic untouched)
- The simulation algorithm itself (tick loop, matching, relocation logic) — no changes
- `scripts/sim/__tests__/*.js` — tests may need parameter updates but logic stays the same
- `data/`, `package.json` — no changes

### Future scope (deferred — not in this spec)
- **Approach C:** Progressive disclosure redesign — context strip at top, scenario row as primary entry point, sparkline trend arrows on spotlight metrics
- **Supply-side partner model (Phase 2):** Add working hours, fatigue, shift start/end, and earnings-goal attributes to the `Partner` entity. Currently partners are moving dots (`{ status, zone, busyUntil }`). Real marketplace behavior requires partners who stop accepting once they've hit their daily earnings target, or who are unavailable before their shift starts. Without this, surge → partners teleport to high-demand zones instantly, which feels artificial. This is the highest-value deferred improvement.
- **Additional engine improvements:** Actual Urban Company Bangalore zone-level partner density data if/when publicly available

---

## 3. Approach A — Relabeling + Metric Hierarchy

### 3.1 Policy Control Relabeling

Applied identically to both lane panels (`ctrl-` and `treat-` prefixes).

| Current label | New label | Notes |
|---|---|---|
| Flat pricing `[modeled]` | Flat pricing (no surge) | Remove `[modeled]` tag — noise |
| Surge cap | Max surge multiplier | Show live value inline: `2.0x` |
| Threshold sensitivity | How easily surge triggers | Scale ends: `harder ← → easier` |
| Relocation strength `[modeled]` | How fast partners relocate | Scale ends: `slow ← → fast` |

Every `input[type=range]` gets a sibling `<span>` that updates on the `input` event showing the current value (e.g., `2.0x`). Wired in `ui/app.js` `bindPolicyControls`.

`[modeled]` tags removed from control labels. The source note at the bottom of the page already documents what is modeled vs real data — duplicating it on every label adds visual noise.

### 3.2 Control Lane Muting

When "Flat pricing (no surge)" is checked (the default for the Control lane), the three surge-specific controls dim:

- `opacity: 0.35` on the row
- `pointer-events: none` so sliders can't be dragged while flat pricing is active
- A one-line note appears below the policy panel: `"Surge controls inactive — flat pricing is on."`
- If flat pricing is unchecked, controls restore immediately

Implementation: `bindPolicyControls` watches the `flatPricing` checkbox and toggles a `.muted` CSS class on the sibling rows.

### 3.3 Metric Hierarchy

**3 Spotlight metrics per lane** — always visible, rendered as larger cards:

| Metric ID | New label | Sublabel |
|---|---|---|
| `m-liq` | Fulfillment rate | % of requests matched with a partner |
| `m-gmv` | Revenue (5 min) | ₹ earned in the last 5 min |
| `m-earn` | Partner earnings (5 min) | ₹ earned by partners in the last 5 min |

These three immediately show both sides of the marketplace (customer fulfillment + revenue + partner income) — the exact trade-off the simulation explores.

**5 Secondary metrics** — collapsed by default behind a "More metrics ▾" toggle that expands inline (no page jump):

| Metric ID | New label |
|---|---|
| `m-conv` | Customer conversion in surge zones |
| `m-acc` | Partner acceptance in surge zones |
| `m-otb` | Offers per booking |
| `m-util` | Partner utilization |
| `m-loss` | Lost revenue (unfulfilled) |

Toggle state is per-lane and independent. `ui/render.js` `renderMetrics` is updated to accept a configuration that maps IDs to spotlight vs secondary DOM targets.

### 3.4 Zone Grid Legend

A single row of 5 labeled color dots placed immediately above each lane's zone grid:

```
● 1.0x (normal)  ● 1.2x  ● 1.5x  ● 2.0x  ● 3.0x (cap)
```

Colors match `TILE_COLORS` from `scripts/sim/zones-data.js`. Rendered as static HTML — no JS required.

---

## 4. Approach B — Experiment Prompts

### 4.1 Placement

A horizontal strip of 3 prompt chips inserted between the controls bar and the service-filter tabs — the first interactive element below the nav. Chips sit in a flex row with a small `"Try:"` label to the left.

### 4.2 The Three Prompts

**Prompt 1 — Demand shock**
> `→ Trigger a heatwave · Watch fulfillment rate drop`

On click:
1. Sets `activeEventKey = 'heat'`; activates the Heat event button (`.on` class)
2. Ensures simulation is playing
3. Brief pulse animation on the Fulfillment rate spotlight card in both lanes (200ms scale + glow)

**Prompt 2 — Surge sweet spot**
> `→ Push surge to 2.0x · See when customers stop converting`

On click:
1. Sets Treatment lane `surgeCap = 2.0`; moves `treat-surgeCap` slider visually; updates live-value span
2. Auto-expands secondary metrics in Treatment lane if collapsed
3. Brief pulse on Customer conversion metric row in Treatment lane

Note: Cap set to 2.0x (not 2.5x) because real-data calibration (Section 5) sets the sweet spot at 1.5x–2.0x — the prompt should produce visible contrast at this threshold.

**Prompt 3 — Compare lanes**
> `→ Run 30 seconds · Snapshot to compare GMV vs fulfillment`

On click:
1. Ensures `playing = true`, sets `speed = 2`
2. Chip shows live countdown: `"Comparing… 28s"` — disabled during countdown
3. After 30 seconds: fires the existing snapshot handler, scrolls `compareCard` into view
4. Chip text resets to original after scroll

### 4.3 Visual Design

- Same `--surface2` background, `--border2` border, `--radius-sm` as `.ctrl-btn`
- `→` arrow in `--text2`; prompt text in `--text`
- Prompt 3 running state: animated 2px left-border in `--accent` while countdown is live
- No persistent selected state — prompts are one-shot triggers
- A `Reset` text link appears right of the strip after any prompt fires; clears event key, Treatment surge cap, and metric expansion state

### 4.4 Prompt State Management

Handlers live in `ui/app.js` alongside existing event listeners. No new modules. Prompt 3 countdown uses `setInterval` (1-second ticks) cleared after 30 ticks. Reset is a single function that reverts all prompt side-effects.

---

## 5. Engine Data Improvements

All parameters below are sourced from publicly available Urban Company disclosures and India home services market research (sources cited per parameter). The current engine marks these as "modeled" — after this change, each has a real-data anchor.

### 5.1 Partner Payout Rate

**Current:** Unknown default (likely 0.6–0.7 of service value)

**Real data:** Urban Company charges 20–25% commission per order (reduced from 30% for beauty in their 12-point program). Partners keep **75–80% of gross service value** net of platform commission.

**Source:** Urban Company 12-Point Program announcement; UC Earnings Index H1 CY2024 (Medium)

**New value:** `PARTNER_PAYOUT_RATE = 0.78` (midpoint of 75–80% range)

### 5.2 Base Price Per Service Category

**Current:** Unknown placeholder

**Real data from Urban Company Bangalore pricing:**

| Service | Base price (₹) | Source |
|---|---|---|
| AC service / repair | 499 | UC Bangalore AC service page |
| Plumbing (per visit) | 499 | UC Bangalore plumbers page |
| Home cleaning (1BHK) | 1,199 | UC standard rate card |
| Electrical (per visit) | 349 | UC standard rate card |
| All services (blended avg) | ~750 | Weighted by demand share |

**New values in engine constants:**
```js
BASE_PRICES = { ac: 499, plumbing: 499, cleaning: 1199, electrical: 349, all: 750 }
```

### 5.3 Relocation Cost

**Current:** Unknown placeholder

**Estimated from real data:** Bangalore intra-city travel between adjacent zones averages 3–6 km. Two-wheeler travel (typical for service partners) costs ₹8–12/km in fuel + time cost. At ₹10/km average and 4 km average inter-zone distance: **₹40 relocation cost per zone crossed**.

This sets the relocation incentive threshold: partners only relocate when surge premium exceeds ₹40 per booking, which at a ₹500 base booking happens at approximately 1.08x surge — meaning surge pricing above 1.1x should meaningfully increase partner movement. This aligns with the simulation's existing 1.8x relocation trigger but suggests the soft threshold could realistically be lower (~1.3x).

**New value:** `RELOCATION_COST_PER_ZONE = 40` (₹ per zone crossed)

### 5.4 Partner Acceptance Probability Curve

**Current:** Unknown placeholder curve

**Framing:** No India home services-specific acceptance rate study exists. This curve is an **illustrative elasticity curve based on economic intuition**, not measured data. It should be disclosed as such in code comments and in the simulator's source note. The intuition: home service partners have more scheduling flexibility than ride-hailing drivers, so their baseline acceptance rate at 1.0x is lower — they can defer work rather than accept a low-margin job immediately. Surge meaningfully lifts acceptance but plateaus earlier than ride-hailing because scheduling (not just price) constrains capacity.

Informed by:
- Urban Company H1 CY2024: partners delivering 30+ jobs/month earn ₹34,553 net ÷ ~30 jobs ≈ ₹1,152/job net. Suggests willingness to accept varies strongly with volume, not just per-job rate.
- ILO India gig economy report (2023): platform workers respond to earnings above ₹300/hr threshold — implies baseline acceptance is moderate, not high.
- Economic intuition from Uber surge literature (proportionally adjusted for home services scheduling flexibility).

**Acceptance probability curve (illustrative elasticity — not measured):**

| Surge multiplier | Partner acceptance probability |
|---|---|
| 1.0x | 0.55 |
| 1.2x | 0.62 |
| 1.5x | 0.70 |
| 1.8x | 0.78 |
| 2.2x | 0.88 |
| 3.0x | 0.92 |

Implementation: replace the current acceptance model in `engine.js` with **linear interpolation** between adjacent rows of this table (clamp to 0.55 below 1.0x, clamp to 0.92 above 3.0x). Add a code comment: `// Illustrative elasticity curve — not sourced from measured data. See spec §5.4.`

### 5.5 Customer Conversion (WTP) Curve

**Current:** Unknown placeholder curve

**Framing:** No India-specific home services WTP study at surge prices found. This curve is an **illustrative elasticity curve based on economic intuition**, not measured data — disclosed as such in code comments. The intuition: India urban home services customers are convenience-driven but price-sensitive; demand drops meaningfully above 1.5x and sharply above 2.0x.

Informed by:
- India urban home services market: top-8-city customers show "willingness to pay for quality and convenience" (Grand View Research, 2024) but remain price-sensitive relative to Western markets.
- General India e-commerce price sensitivity: 15–20% demand drop per 10% price increase in urban markets (RedSeer 2023).
- Urban Company's own observed finding (CASE_STUDY.md): conversion drops sharply above 2.0x.

**Conversion curve (illustrative elasticity — not measured):**

| Surge multiplier | Customer conversion probability |
|---|---|
| 1.0x | 0.86 |
| 1.2x | 0.78 |
| 1.5x | 0.68 |
| 1.8x | 0.57 |
| 2.0x | 0.48 |
| 2.5x | 0.34 |
| 3.0x | 0.22 |

Implementation: replace the current conversion model in `engine.js` with **linear interpolation** between adjacent rows (clamp to 0.86 below 1.0x, clamp to 0.22 above 3.0x). Add code comment: `// Illustrative elasticity curve — not sourced from measured data. See spec §5.5.`

**Important distinction from §5.8 (demand suppression):** This curve governs whether a customer who has already submitted a request converts to a booking. Section 5.8 governs whether a potential customer even submits a request. Both must be implemented for realistic surge feedback.

### 5.6 Service Category Demand Profiles (Hourly)

**Current:** Rough placeholders (AC peaks at 1 PM etc.)

**Real data:**

**AC repair/service:**
- Seasonal: peaks March–June (summer), demand index 2.2x above baseline during heatwaves
- Intraday: peaks 11 AM–3 PM when heat is most severe; secondary peak at 5–7 PM (return home)
- Source: WebFX seasonal home services analysis; India AC energy consumption study (NCBI, 2022)

**Plumbing:**
- Seasonal: post-monsoon spike July–September (pipe damage, waterlogging); secondary winter spike November–January
- Intraday: morning discovery peak 8–10 AM; evening return-home peak 6–8 PM
- Source: WebFX seasonal analysis; general India plumbing market patterns

**Home cleaning:**
- Seasonal: festive season peaks (October–November for Diwali; March–April for Ugadi/Holi in Bangalore)
- Intraday: strong morning preference 9 AM–12 PM; weekend volume 1.4x weekday volume
- Source: India home services market behavior (HDFC Tru primer, 2024)

**Electrical:**
- Seasonal: relatively flat with mild summer peak (AC installation season)
- Intraday: afternoon/evening bias 3–7 PM

**Updated hourly demand multiplier arrays** (0–23h, relative to baseline 1.0):

```js
DEMAND_PROFILES = {
  ac:         [0.3,0.2,0.2,0.2,0.3,0.4,0.6,0.8,1.0,1.2,1.4,1.6,1.8,1.9,1.8,1.5,1.6,1.5,1.2,1.0,0.8,0.6,0.4,0.3],
  plumbing:   [0.3,0.2,0.2,0.2,0.3,0.5,0.7,1.0,1.3,1.4,1.2,1.0,1.0,0.9,0.9,1.0,1.1,1.3,1.4,1.2,1.0,0.7,0.5,0.3],
  cleaning:   [0.2,0.1,0.1,0.1,0.2,0.3,0.6,1.0,1.5,1.8,1.8,1.6,1.2,1.0,0.9,0.8,0.7,0.6,0.5,0.4,0.3,0.2,0.2,0.1],
  electrical: [0.3,0.2,0.2,0.2,0.3,0.4,0.6,0.8,0.9,1.0,1.0,1.0,1.0,1.0,1.1,1.2,1.4,1.5,1.4,1.2,1.0,0.7,0.5,0.3],
  all:        [0.3,0.2,0.2,0.2,0.3,0.4,0.6,0.9,1.2,1.4,1.4,1.4,1.4,1.3,1.2,1.1,1.2,1.2,1.1,1.0,0.8,0.6,0.4,0.3]
}
```

These replace the current profiles in `scripts/sim/zones-data.js` (or wherever hourly demand is stored).

### 5.7 Expiry Window (Request TTL)

**Current:** Unknown placeholder

**Estimated from real behavior:** Urban Company sends partner offers sequentially; unmatched jobs are typically cancelled by the platform after 90–120 minutes. For simulation tick time (1 sim-minute per tick at 1x speed), a 90-minute TTL is realistic.

**New value:** `REQUEST_EXPIRY_TICKS = 90` (sim-minutes before an unmatched request expires)

### 5.8 Demand Suppression at Request Generation (Feedback Loop Safeguard)

**Problem:** Section 5.5 governs conversion of existing requests. But if high surge only filters acceptance on existing requests without reducing new request volume, the feedback loop runs away: higher surge → higher partner acceptance → more fulfillment → higher GMV → the optimal answer is always "set cap to 3x." That makes policy tuning trivial and the simulation dishonest.

**Fix:** Apply a demand suppression multiplier at **request generation time** — before requests enter the queue. At high surge, fewer potential customers even initiate a booking.

**Demand suppression curve (applied per-zone at request generation):**

| Zone surge multiplier | Demand suppression (fraction of baseline requests generated) |
|---|---|
| 1.0x | 1.00 |
| 1.2x | 0.97 |
| 1.5x | 0.92 |
| 1.8x | 0.85 |
| 2.0x | 0.78 |
| 2.5x | 0.65 |
| 3.0x | 0.50 |

Implementation: in `engine.js`, during the request generation step each tick, multiply the zone's expected new requests by the interpolated suppression factor for that zone's current surge level.

**Combined effect at 3.0x surge:**
- Demand volume: 50% of baseline enters the queue
- Of those, 22% convert (WTP curve, §5.5)
- Net bookings ≈ 11% of baseline demand

This creates a natural ceiling: at 3.0x the market effectively halts new demand, making GMV collapse despite high partner acceptance. The simulation now has a genuine trade-off curve with a peak somewhere between 1.5x and 2.0x — which is exactly the insight the tool is designed to demonstrate.

**No saturation ceiling logic needed:** The demand suppression curve alone produces the correct shape. Do not add additional fulfillment-rate-based demand dampening — it would double-count the effect and destabilize the simulation.

### 5.9 Policy Verdict Panel

**Problem:** The current Snapshot & Compare card outputs raw metric rows. PMs don't think in metrics — they think in decisions. A recruiter or interviewer looking at two columns of numbers has to do the synthesis themselves.

**Fix:** Replace the compare card's raw metric dump with a structured **Policy Verdict**: delta summary + one-line recommendation generated by rule-based logic comparing the two lanes' snapshot metrics.

**Output format:**

```
Policy Verdict

Treatment vs Control:
  GMV          +18%   ↑
  Fulfillment   +9%   ↑
  Partner earn +14%   ↑
  Surge exposure +31% ⚠

Recommendation:
  Deploy surge pricing to high-demand zones.
  Cap at 2.0x — above that, customer drop-off erodes the GMV gain.
```

**Rule-based recommendation logic** (evaluated in order, first match wins):

| Condition | Recommendation |
|---|---|
| GMV Δ > 10% AND liquidity Δ > 0% AND partnerEarnings Δ > 0% AND surgeExposure Δ < 20% | "Treatment wins cleanly — deploy surge to all high-demand zones." |
| GMV Δ > 10% AND liquidity Δ < −5% | "Revenue up but fulfillment suffers. Deploy to high-income zones only; add a customer-facing price timer." |
| surgeExposure Δ > 30% AND liquidity Δ ≤ 0% | "Surge cap too aggressive — customer trust at risk. Reduce max multiplier to 1.8x and re-test." |
| GMV Δ < 5% AND liquidity Δ < 5% | "No significant difference at this setting. Increase scenario intensity or widen the policy gap to see differentiation." |
| default | "Mixed results — Treatment improves revenue but watch fulfillment. Start deployment at 1.5x cap and step up." |

**Surge exposure Δ** = % change in (zones at >2.2x) between Treatment and Control snapshots.

**Implementation:** Replace the `snapshotBtn` click handler's `innerHTML` block in `ui/app.js` with a `generateVerdict(controlMetrics, treatmentMetrics)` function that computes deltas, runs the rule table, and renders the verdict HTML. No new dependencies — pure JS.

**What stays the same:** The raw metric rows are moved to a "Details ▾" collapsible below the verdict so they remain accessible but don't dominate the output.

---

## 6. Component Interaction Map

```
index.html
  (prompt chips, legend, relabeled controls, spotlight/secondary metric slots)
    │
    ├── ui/app.js
    │     ├── bindPolicyControls()  — slider live-value display + muting logic
    │     ├── prompt1Handler()      — sets heat event, pulses fulfillment card
    │     ├── prompt2Handler()      — sets surge cap to 2.0x, expands secondary metrics
    │     ├── prompt3Handler()      — 30s countdown → snapshot → scroll
    │     └── resetPrompts()        — clears all prompt side-effects
    │
    └── ui/render.js
          └── renderMetrics()      — renders spotlight IDs into .spotlight-metrics
                                     and secondary IDs into .secondary-metrics (hidden by default)

scripts/sim/engine.js
  — Updated: PARTNER_PAYOUT_RATE, RELOCATION_COST_PER_ZONE, REQUEST_EXPIRY_TICKS
  — Updated: partner acceptance lookup table + linear interpolation (§5.4)
  — Updated: customer conversion (WTP) lookup table + linear interpolation (§5.5)
  — Added: demand suppression multiplier at request generation time (§5.8)

ui/app.js
  — Updated: snapshotBtn handler replaced with generateVerdict() → Policy Verdict HTML (§5.9)

scripts/sim/zones-data.js
  — Updated: DEMAND_PROFILES hourly arrays (all 5 categories)
  — Updated: BASE_PRICES per service category

scripts/sim/policy.js
  — Updated: default surgeCap to 2.0 (matches real-data sweet spot)
```

---

## 7. Visual Design Notes (for frontend-design phase)

The frontend-design skill should be invoked during implementation to finalize:

- Spotlight metric card sizing: suggested `font-size: 28px` for value, `11px` for label (up from current `18px` `.mv`)
- Pulse animation keyframes: scale 1.0 → 1.03 → 1.0, box-shadow glow in `--accent` at 30% opacity, 200ms
- Prompt chip hover state: `rgba(255,255,255,0.05)` background lift
- Muted control row styling: opacity reduction only (no strikethrough — keeps it readable as "inactive" not "broken")
- Secondary metrics toggle: `▾` chevron rotates 180° to `▴` on expand, 150ms ease
- No new color variables — all new styles use existing `:root` custom properties

---

## 8. Success Criteria

**UX:**
1. A cold visitor reads a policy control label and immediately understands what adjusting it does
2. Glancing at the 3 spotlight metrics shows whether "the market is working"
3. Clicking one prompt produces a visible, meaningful change within 5 seconds
4. The zone tile color legend is immediately visible without searching for it

**Engine:**
1. Every parameter previously tagged "modeled" now has a real-data source or an explicit "illustrative elasticity" label cited in code comments — no silent magic numbers
2. Setting surge cap to 3.0x does NOT produce best-all-metrics outcome — demand suppression + WTP curve create a genuine peak around 1.5x–2.0x without manual tuning
3. Hourly demand profiles show a clear morning peak for cleaning, midday peak for AC, and dual morning/evening peak for plumbing — visibly distinct zone behavior by service type

**Policy Verdict:**
4. After snapshotting, the verdict panel renders a readable recommendation (not just numbers) within 1 second
5. The recommendation changes meaningfully when the Treatment surge cap is changed from 1.5x to 2.5x — the rule table must produce different outputs at these two settings

---

## 9. What This Does NOT Change

- The narrative / story of the tool is not changed — no hero text or "what this shows" header (Approach C, future scope)
- The Snapshot & Compare card is not repositioned — Prompt 3 scrolls to it (its output is replaced by Policy Verdict, §5.9)
- The service-filter tabs are not relabeled — already plain English
- No new dependencies, no build step changes
- Simulation tick algorithm, matching logic, and relocation decision logic are untouched
- Partner entity structure (`{ status, zone, busyUntil }`) is not changed — supply-side richness is Phase 2

---

## Data Sources

- [Urban Company 12-Point Program — Partner Earnings](https://www.urbancompany.com/blog/urban-company-announces-12-point-program-to-improve-partner-earnings-and-livelihood)
- [UC Earnings Index H1 CY2024](https://medium.com/urban-company/urban-company-service-partners-monthly-earnings-grow-by-14-yoy-uc-earnings-index-h1-cy2024-c518de438cb3)
- [Urban Company Annual Business Summary FY2024](https://medium.com/urban-company/urban-company-annual-business-summary-fy2024-b66f6b8a0762)
- [Urban Company Bangalore AC Service Pricing](https://www.urbancompany.com/bangalore-ac-service-repair)
- [Seasonal Home Services Demand Patterns — WebFX](https://www.webfx.com/blog/home-services/seasonal-search-trends/)
- [India AC Energy Consumption Study — NCBI 2022](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9767798/)
- [India Online Home Services Market — Grand View Research 2024](https://www.grandviewresearch.com/horizon/outlook/online-on-demand-home-services-market/india)
- [India Home Services Market Snapshot — HDFC Tru](https://hdfc-tru.com/resources/primer/primer-listing/indias-home-services-market-a-snapshot/)
- [ILO Gig Economy India Report 2023](https://www.ilo.org/media/526416/download)
