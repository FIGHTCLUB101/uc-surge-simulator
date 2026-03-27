# Urban Company — Hyper-Local Surge Pricing & Matching Engine Simulator

> A portfolio project demonstrating product thinking, data-calibrated simulation, and PM metrics design for a two-sided home services marketplace.

---

## Overview

This project simulates a **hyper-local surge pricing and partner matching engine** for Urban Company's Bangalore market. It models real-world supply-demand imbalances at the neighbourhood (geohash) level and dynamically adjusts service prices to incentivise partners to move to high-demand zones — mirroring the core marketplace problem Urban Company solves at scale every day.

The simulator is built as a fully interactive web dashboard that a PM, analyst, or interviewer can explore without any setup.

---

## Live Demo

> Open `surge_simulator.html` in any modern browser — no server required.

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

#### Layer 1 — Temporal demand baseline (REAL)
Hourly demand multipliers are calibrated to **Uber Movement Bangalore 2020** aggregate travel demand data, normalised to a 0–1 scale with peak at 1.0. This captures real urban mobility patterns: the morning ramp from 7–9 AM, the midday plateau, and the evening peak at 7–9 PM.

```
Source: https://movement.uber.com/
Data:   Bangalore wards, 2019–2020, Hourly Aggregate (Weekdays)
Format: CSV — sourceid, dstid, hod, mean_travel_time
Mirror: https://github.com/syedmisbah/Uber-movement-bangalore-dataset
```

#### Layer 2 — Zone baseline demand index (REAL)
Each of the 12 Bangalore zones is assigned a baseline demand weight using two proxies:

- **Population density index** — derived from Census of India 2011, Primary Census Abstract, ward-level data for Bengaluru Urban district. Koramangala, Indiranagar, and BTM Layout rank highest.
- **Income proxy index** — derived from Census 2011 household amenities data (vehicle ownership, internet access as income proxies), cross-referenced with published UC booking density by neighbourhood.

```
Source: https://censusindia.gov.in/census.website/data/census-tables
Data:   Primary Census Abstract — Town/Village/Ward Level, Karnataka
Table:  H-series household amenities tables, Bengaluru Urban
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
├── surge_simulator.html      # Main interactive dashboard (standalone, no dependencies)
├── README.md                 # This file
├── DATASETS.md               # Full dataset links and access instructions
└── assets/
    └── (optional screenshots)
```

---

## How to Run

```bash
# Option 1 — open directly in browser
open surge_simulator.html

# Option 2 — serve locally (avoids any CORS edge cases)
python3 -m http.server 8080
# then open http://localhost:8080/surge_simulator.html
```

No npm install, no build step, no API keys required.

---

## How to Host (Free)

### GitHub Pages
1. Push this repo to GitHub
2. Go to Settings → Pages → Deploy from branch → `main` → `/ (root)`
3. Your dashboard will be live at `https://yourusername.github.io/repo-name/surge_simulator.html`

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
