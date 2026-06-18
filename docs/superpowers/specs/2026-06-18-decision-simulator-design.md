# Decision Simulator + Real Metrics Engine — Design

## Purpose

The current simulator narrates PM metrics (conversion rate, partner acceptance) as closed-form
formulas derived from the surge multiplier — they don't match their own stated definitions
("bookings completed / requests initiated", "acceptances / offers"). This spec replaces that with
a real, countable simulation: individual `Request` and `Partner` objects with a lifecycle, run
in two parallel city instances (control vs. treatment) so the user can actually set a surge policy
and see the GMV / liquidity / partner-earnings tradeoff play out — turning the project from a
dashboard that *describes* PM judgment into a tool that *exercises* it.

This spec covers tracks A (real metrics engine) and B (decision simulator) from the prior
improvement discussion. Track C (real Bangalore map visualization) is an independent follow-up
spec, out of scope here.

## What stays real vs. what's a modeled assumption

- **Real, unchanged:** Layer 1 (Uber Movement 2018 hourly demand curve) and Layer 2 (Census 2011
  zone population weighting) — both already built and verified in a prior session. `computeDemand()`
  is untouched.
- **Modeled assumptions, explicitly labeled in UI and docs as "modeled, not measured":**
  accept-probability-vs-surge curve, request expiry window, service duration, partner commission/
  payout rate, base price (₹599, carried over from the existing code — also re-labeled, since it
  was previously mis-attributed to "UC public disclosures" without a real source).

This distinction must be visible in the dashboard itself (a small tag near GMV/earnings cards),
not just in markdown docs — that's the lesson from the earlier "REAL DATA" overclaiming issue.

## File structure

All loaded via `<script type="module">` from `index.html`. No build step, no npm install.

```
index.html                     — markup + module entrypoint (script block removed, replaced by imports)
scripts/sim/
  zones-data.js                 — existing real data: 12 zones, UBER_HOURLY, SVC_PROFILES (moved, not changed)
  entities.js                    — Request and Partner factories
  engine.js                       — CityEngine: pure tick(state, policy, rng) -> state
  policy.js                        — PolicyConfig defaults + validation
  metrics.js                        — rolling-window counters -> liquidity/conversion/acceptance/GMV/earnings
ui/
  render.js                          — renders one city panel (zone tiles, metric cards, chart)
  app.js                              — instantiates two CityEngines, wires policy controls, snapshot/compare
scripts/sim/__tests__/
  engine.test.js                       — node --test, deterministic seeded assertions, no DOM
```

## Data model

```js
Request {
  id, zoneIdx, createdAtTick,
  status: 'queued' | 'offered' | 'accepted' | 'fulfilled' | 'expired',
  offeredToPartnerId, lockedPrice, attempts   // attempts: how many partners this was offered to
}
Partner {
  id, zoneIdx, status: 'idle' | 'offered' | 'busy', busyUntilTick
}
PolicyConfig {
  surgeCap,            // 1.5–3.0, replaces hardcoded 3.0
  thresholdScale,       // 0.7–1.3, scales the 6 base ratio cutoffs proportionally
  flatPricing,           // bool — forces multiplier to 1.0 when true
  relocationStrength,     // 0–1, scales partner relocation probability
  relocationThreshold,     // surge level above which relocation is considered (default 1.8)
  relocationCostRate,       // fraction of a job's average price deducted per relocation move
  maxOffersPerRequest        // cap on multi-hop re-offer attempts within a tick (default 3)
}
```

## Tick algorithm (per zone, per tick)

1. **Demand → spawn**: unchanged `computeDemand()` drives `round(demand * spawnRate)` new
   `Request`s (status `queued`).
2. **Expiry**: `queued` requests older than `maxWaitTicks`, or that have exhausted
   `maxOffersPerRequest` re-offer attempts, become `expired` (counts as lost demand — this is
   what makes liquidity/conversion real instead of formulaic).
3. **Matching (multi-hop within the tick)**: pair idle partners with queued requests FIFO. When a
   partner rejects an offer (step 4), the request is **immediately re-offered to the next idle
   partner in the same tick**, incrementing `attempts`, instead of waiting for the next tick — a
   1-tick-resolution queue artificially deflates conversion and isn't a real marketplace dynamic.
   This continues until the request is accepted, runs out of idle partners to try this tick, or
   hits `maxOffersPerRequest`. Price is locked at the zone's current (policy-adjusted) surge
   multiplier at first offer.
4. **Offer resolution**: each offered partner accepts with probability driven by surge level
   (modeled curve, documented in `policy.js`). Accept → `accepted`, partner → `busy` for a
   modeled service duration. Reject → re-enter matching per step 3, partner returns to `idle`.
5. **Completion**: partners past `busyUntilTick` → `idle`; their request flips `accepted` →
   `fulfilled`.
6. **Relocation**: idle partners in low-surge zones relocate toward the highest-surge zone with
   probability scaled by `policy.relocationStrength`, only above `policy.relocationThreshold`.
   Each relocation deducts `relocationCostRate * avgPrice` from that partner's earnings ledger —
   makes `relocationStrength` an actual tradeoff (chasing surge costs something) rather than a
   free dial. (Restricting relocation targets to *neighboring* zones specifically is deferred to
   the map spec, track C, once real zone adjacency exists from geometry — a hand-authored
   adjacency table now would just be redone there.)

## Metrics (rolling ~30-tick window, real counts)

- `liquidity = fulfilled / (fulfilled + expired)`
- `conversion (surge zones) = fulfilled / (fulfilled + expired)` restricted to requests created
  while that zone's surge was > 1.5x
- `partner acceptance = accepted / offered`, restricted to offers made while surge was > 1.5x
- `offer-to-booking ratio = total offer attempts / accepted requests` — average number of
  partners a job had to be offered to before acceptance (enabled directly by `attempts` tracking)
- `zones in surge` = zones with current multiplier > 1.5x; `peak surge exposure` = > 2.2x
- `GMV` = sum of `lockedPrice` over fulfilled requests in window
- `partner earnings` = `(GMV * payoutRate) - relocation costs`, shown as a per-zone average —
  tagged "modeled, not measured" in the UI
- `driver utilization rate = ticks spent busy / total active-partner-ticks`
- `unfulfilled demand revenue loss = sum(lockedPrice-equivalent) over expired requests` — what
  the would-be price would have been, quantifying money left on the table
- `surge multiplier distribution` — histogram of fulfilled-request counts bucketed by the
  multiplier they were priced at (1.0x / 1.2x / 1.5x / 1.8x / 2.2x+), shown as a small bar chart —
  answers "is surge fixing supply holes or price-gouging the whole city?"

## Scenario Player

A dropdown of named, multi-effect presets layered on top of the existing event-button system
(`EV_CFG`), applied to both Control and Treatment simultaneously so the comparison stays valid:

- **"Monsoon Downpour"** — 3x demand spike across 4 central zones + `relocationStrength` halved
  for the scenario's duration (rain slows partner movement too).
- **"Midnight Concert"** — a sharp, localized demand spike in one peripheral zone at a fixed tick,
  testing whether supply can relocate there before requests start expiring.

This is the headline "watch how my policy handles a shock vs. flat pricing" demo moment.

## Two-instance A/B comparison

Two `CityEngine` instances (Control, Treatment) share the same simulated clock and the same
random-seed stream offset, so both see identical underlying demand events and differ only by
policy — otherwise a comparison is noise. **Default**: Treatment = current surge model
(`flatPricing: false`), Control = flat pricing (`flatPricing: true`) — i.e., the A/B test the
case study already proposes running, available out of the box.

UI: two side-by-side panels (zone grid + metric cards each), one shared clock, a policy panel per
side, and a **"Snapshot & Compare"** button that freezes both sides' rolling-window metrics into a
delta comparison card (GMV, liquidity, conversion, partner acceptance, partner earnings).

## Testing

`engine.js`'s `tick()` is a pure function of `(state, policy, rng)` → `state`. `engine.test.js`
runs via `node --test` (built-in, zero dependencies) with a seeded RNG for determinism, e.g.:
asserting that a lower `surgeCap` over N ticks produces lower cumulative GMV than a higher cap
under otherwise identical demand events.

## Phase 2 (separate implementation pass, after core engine tests pass): Supply churn

Once the core engine (multi-hop matching, relocation cost, new metrics, scenario player) is built
and `engine.test.js` is green, extend the model with a partner **pool** instead of a fixed roster:

- Add a rolling earnings window per partner (`earningsHistory`, last ~100 ticks).
- A partner whose rolling average earnings drop below a threshold, or who has been `idle` for too
  many consecutive ticks, goes `offline` (removed from the active roster — modeled as leaving the
  marketplace, not just relocating).
- New partners can come `online` based on a baseline hourly-rate signal or sustained high global
  surge — i.e., supply responds to opportunity, not just policy commands.
- **Timescale risk, called out explicitly**: thresholds need tuning so the effect is visible
  within a 1–2 minute interview demo, not just over a theoretical "100 ticks" that never
  manifests at default simulation speed. Tune `tickToMinutes` / threshold values together, and
  verify visually (not just via unit test) before considering this phase done.
- This is the mechanic that demonstrates the project's central thesis end-to-end: run Control
  (flat pricing) long enough and watch `driver utilization` first look fine, then liquidity
  collapse as partners churn out — vs. Treatment (surge) sustaining supply. Labeled "modeled, not
  measured" like the rest of the marketplace-mechanics layer — no real UC churn-elasticity data
  exists publicly to calibrate this against.

## Out of scope for this spec

- Real Bangalore map visualization (separate spec, track C)
- Real Layer 3 (service-category) data sourcing (separate spec, track D)
- Deployment / GitHub Pages (separate spec, track E)
- Zone-adjacency-constrained relocation (folded into track C once real geometry exists)
