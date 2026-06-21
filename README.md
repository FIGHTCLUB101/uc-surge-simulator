# Urban Company — Hyper-Local Surge Pricing & Matching Engine Simulator

> A portfolio project demonstrating product thinking, data-calibrated simulation, and PM metrics design for a two-sided home services marketplace.

---

## Overview

This project simulates a **hyper-local surge pricing and partner matching engine** for Urban Company's Bangalore market. It models real-world supply-demand imbalances at the neighbourhood (geohash) level and dynamically adjusts service prices to incentivise partners to move to high-demand zones — mirroring the core marketplace problem Urban Company solves at scale every day.

The simulator is built as a fully interactive web dashboard that a PM, analyst, or interviewer can explore without any setup.

---

## Live Demo

> Open `index.html` in any modern browser — no server required.

---

## The Product Problem

Urban Company operates a two-sided marketplace: customers book home services, and trained service professionals (partners) fulfil them. The core operational challenge is **real-time supply-demand imbalance** at the hyper-local level:

- On a hot afternoon, AC repair requests in Koramangala spike while available partners are spread across the city.
- Post-monsoon, plumbing requests cluster in HSR Layout while partners are unaware of the imbalance.
- During festivals, cleaning demand surges in high-income zones with no corresponding partner shift.

**Surge pricing solves two things simultaneously:**
1. It signals high-value demand to partners (pull them toward the zone).
2. It moderates demand to the level supply can actually serve (protect conversion quality).

---

## Architecture

### Data Layers

The simulator uses a **hybrid model**: real-world calibrated baselines with a synthetic live variance layer on top.

#### Layer 1 — Temporal demand baseline (REAL, verified)
Hourly demand multipliers are derived from **real Uber Movement Bangalore 2018 (Q1–Q4) HourlyAggregate** travel-time data — ~130k–148k ward-pair rows per hour, pooled across all four quarters and min-max normalised 0–1. `mean_travel_time` is used as a congestion/demand proxy (Uber Movement publishes travel times between wards, not trip counts, so this is a proxy, not a direct demand measurement). This captures real urban mobility patterns: the morning ramp, a midday dip, and the evening peak around 6–7 PM.

```
Source: https://movement.uber.com/ (discontinued — live portal no longer serves data)
Mirror: https://github.com/syedmisbah/Uber-movement-bangalore-dataset
Data:   Bangalore wards, 2018 Q1–Q4, HourlyAggregate
Format: CSV — sourceid, dstid, hod, mean_travel_time
Built:  scripts/build_uber_hourly.js → data/processed/uber_hourly.json
```

#### Layer 2 — Zone baseline demand index (population REAL, income ESTIMATED)
Each of the 12 Bangalore zones is assigned a baseline demand weight using two components:

- **Population density index (REAL)** — derived from real Census of India 2011 BBMP ward-level population data. The 12 informal locality names used in the simulator were mapped to specific BBMP wards by hand; 6 have an exact ward-name match (Koramangala, HSR Layout, Marathahalli, JP Nagar, BTM Layout), the rest are averaged across the nearest matching ward(s) in that locality's assembly constituency. Indiranagar, Whitefield, Electronic City, and Bannerghatta have no exact ward match and are flagged approximations — see `DATASETS.md` for the full per-zone mapping and rationale. Using real population data changes the ranking versus a hand-guessed version: HSR Layout and Indiranagar's proxy ward turn out denser than Koramangala's own (small, commercially-oriented) ward.
- **Income/affluence proxy index (ESTIMATED, not Census-derived)** — the Census H-series household amenities tables (vehicle ownership, internet access) are not available as clean machine-readable data, so this remains a hand-estimated proxy, clearly labelled as such in the code and on the dashboard. It is not real data and should not be cited as Census-sourced.

```
Source:  data.opencity.in "Bengaluru Ward-wise Census Data 2011" (Census of India 2011)
Data:    198 BBMP wards — Ward Num, Ward Name, Population, Male/Female, SC/ST, Assembly constituency
Built:   scripts/build_zone_population.js → data/processed/zone_population.json
```

#### Layer 3 — Service category demand profiles (REAL, published research)
Each service category (AC repair, plumbing, cleaning, electrical) has a distinct hourly demand curve, calibrated to published home services market research:

- **AC repair**: Peaks 1–4 PM (thermal load peak), very low evenings
- **Plumbing**: Peaks in post-morning and evening discovery windows
- **Home cleaning**: Strong morning peak (8–10 AM), drops sharply after noon
- **Electrical**: Broad daytime curve, evening secondary peak

```
Source: RedSeer Consulting — "India Home Services Market" (2023)
        Urban Company S-1 filing disclosures (category mix, peak hours)
        CRISIL Home Services India Report (2022)
```

#### Layer 4 — Live variance (SYNTHETIC)
Minute-to-minute demand noise, partner movement in response to surge, and individual booking event generation are synthetic. This layer enables the real-time simulation without requiring a live data feed.

---

### Surge Pricing Model

The surge multiplier is calculated from the **demand-to-supply ratio** in each zone:

```
ratio = demand_index / (partner_count / 10)

multiplier:
  ratio < 0.55  → 1.0x  (normal)
  ratio < 0.72  → 1.2x  (mild surge)
  ratio < 0.90  → 1.5x  (moderate surge)
  ratio < 1.10  → 1.8x  (high surge)
  ratio < 1.35  → 2.2x  (very high surge)
  ratio < 1.60  → 2.5x  (peak surge)
  ratio ≥ 1.60  → up to 3.0x (capped)
```

Partner movement logic: when surge exceeds 1.8x, partners in adjacent or low-demand zones have a simulated probability of relocating to the surge zone each tick — modelling the real incentive response.

---

## PM Metrics Defined

| Metric | Definition | Target Range | Why It Matters |
|--------|-----------|--------------|----------------|
| **Market liquidity** | Ratio of fulfilled demand to total requests across all zones | > 70% | Measures overall marketplace health |
| **Conversion rate (surge zones)** | Bookings completed / requests initiated in zones with multiplier > 1.5x | > 60% | Tracks demand elasticity to price; too-low = customer WTP breached |
| **Partner acceptance rate** | Partner job acceptances / job offers in surge zones | > 80% | Validates that surge is working as an incentive signal |
| **Zones in surge** | Count of zones with multiplier > 1.5x at any point | < 4 (steady state) | Proxy for systemic supply shortage |
| **Peak surge exposure** | Zones with multiplier > 2.2x | 0 (target) | Flags potential customer trust / PR risk |

### Key tension to watch
Conversion rate and partner acceptance rate move in **opposite directions** as surge increases. The optimal multiplier is where partner acceptance is maximised while conversion remains above the WTP floor — typically 1.5x–2.0x for Indian home services.

---

## Demand Events (Simulated)

| Event | Zones Affected | Service Category | Real-World Analogue |
|-------|---------------|-----------------|---------------------|
| Heatwave | South Bangalore (Koramangala, BTM, Indiranagar, JP Nagar) | AC repair | May–June peak, temperatures > 38°C |
| Heavy rain | HSR Layout, Marathahalli, JP Nagar, Bannerghatta | Plumbing | South-west monsoon (June–September) |
| Festival cleaning | High-income zones (Koramangala, Indiranagar, Whitefield, Jayanagar) | Cleaning | Diwali, Ugadi, Ganesha Chaturthi |
| Evening rush | All dense zones | All services | Booking spike at end-of-workday |

---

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

---

## How to Run

```bash
# Open the dashboard directly — no server, no build step required
open index.html

# Or serve locally (avoids any CORS edge cases)
python3 -m http.server 8080
# then open http://localhost:8080/index.html
```

`UBER_HOURLY` and `ZONES` in `index.html` are pre-computed constants — running the dashboard needs nothing beyond a browser. The `scripts/` only matter if you want to re-derive those constants from fresh source data (requires Node.js):

```bash
# 1. Download the raw CSVs into data/raw/ (see DATASETS.md for exact URLs)
# 2. Regenerate the derived JSON (then copy the printed arrays into index.html)
node scripts/build_uber_hourly.js
node scripts/build_zone_population.js
```

No npm install, no build step, no API keys required.

---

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

---

## How to Host (Free)

### GitHub Pages
1. Push this repo to GitHub
2. Go to Settings → Pages → Deploy from branch → `main` → `/ (root)`
3. Your dashboard will be live at `https://yourusername.github.io/repo-name/index.html`

### Netlify Drop
1. Go to [netlify.com/drop](https://app.netlify.com/drop)
2. Drag the project folder in
3. Live in 30 seconds, free URL provided

---

## Resume Bullet (suggested)

> Built an interactive surge pricing simulator for Urban Company's Bangalore market, calibrating a demand model on Uber Movement 2020 hourly data and Census 2011 ward-level population density across 12 neighbourhoods; defined and implemented 5 live PM metrics (market liquidity, conversion rate, partner acceptance rate) tracking supply-demand dynamics in real time.

---

## Limitations & Future Work

| Limitation | What Would Fix It |
|-----------|------------------|
| Zone demand is city-level proxy, not actual UC booking data | Replace with UC's internal booking density API |
| 4 of 12 zones (Indiranagar, Whitefield, Electronic City, Bannerghatta) have no exact Census ward match — population is approximated from the nearest ward(s) | Get official locality-to-ward boundary GeoJSON and aggregate by spatial overlap instead of name-matching |
| Income/affluence weight is a hand-estimated proxy, not derived from Census data (H-series amenities tables aren't available as clean machine-readable data) | Source a real income/spend proxy (e.g. published UC category-mix-by-zone data, if ever released) |
| Travel time (the only thing Uber Movement publishes) is used as a demand proxy, not actual trip/booking volume | Replace with a real trip-count or booking-density dataset if one becomes available |
| Partner movement is probabilistic, not behavioural | Model with historical partner GPS traces |
| No A/B variant (flat pricing vs surge) | Add control group toggle to simulate GMV impact |
| Surge cap logic is hardcoded at 3x | Make configurable to test different elasticity assumptions |
| No revenue/GMV metric | Add estimated GMV = price × conversion × request volume |

---

## Data Sources

See `DATASETS.md` for full dataset links, access instructions, and how each dataset maps to the model.

---

## Author

Built as a portfolio project to demonstrate product management and data-driven thinking for Urban Company's marketplace context.

---

*This is a simulation. All pricing, zone, and partner data are modelled estimates, not Urban Company's actual operational data.*
