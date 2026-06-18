# Datasets Reference

All datasets used to calibrate the surge pricing simulator. Each entry includes the direct link, what was extracted, and how it maps to the model.

---

## 1. Uber Movement — Bangalore Hourly Travel Demand

**Used for:** Temporal demand baseline (hourly multipliers by time of day)

| Field | Detail |
|-------|--------|
| Provider | Uber Technologies, Inc. |
| Coverage | Bangalore wards, 2016–2020 |
| Granularity | Zone-to-zone, hour of day, weekday/weekend |
| Format | CSV |
| Licence | Free to use; attribution required |

### Access Links

| Resource | URL |
|----------|-----|
| Official Uber Movement portal | https://movement.uber.com/ |
| Bangalore ward boundaries (GeoJSON) | https://github.com/datameet/Municipal_Spatial_Data |
| GitHub mirror of Bangalore dataset | https://github.com/syedmisbah/Uber-movement-bangalore-dataset |
| QGIS tutorial for this dataset | https://www.qgistutorials.com/en/docs/3/travel_time_analysis.html |

### How to Download
1. Go to https://movement.uber.com/
2. Select city: **Bengaluru, India**
3. Choose **Travel Times by Hour of Day (Weekdays Only)**
4. Select year **2019 or 2020**, Quarter of your choice
5. Download as CSV

### What Was Extracted
`mean_travel_time` was averaged across every ward-pair, per hour-of-day (`hod`), pooling all four 2018 quarters (~130k–148k rows per hour — full file sizes match GitHub's reported `Content-Length` exactly, confirmed by direct download). The result was min-max normalised 0–1. Peak lands at hour 18 (6–7 PM), consistent with evening congestion. This is a **congestion proxy, not a literal demand/trip-count measurement** — Uber Movement only publishes travel times, never trip volumes, so "higher travel time → more activity that hour" is an assumption, not a direct read of demand.

Reproducible: `node scripts/build_uber_hourly.js` (after downloading the 4 raw CSVs into `data/raw/`) regenerates `data/processed/uber_hourly.json`, whose `normalised` array is what's embedded in `index.html` as `UBER_HOURLY`.

**Note on dates:** the live `movement.uber.com` portal referenced above is discontinued and no longer serves data (as of 2026). The only available data, via the GitHub mirror, covers **2016–2018** — not 2019–2020 as earlier documentation here claimed. We used the 2018 quarters (most recent available).

---

## 2. Census of India 2011 — Ward-Level Population Data (Bengaluru Urban)

**Used for:** Zone baseline demand index (population density weight per neighbourhood)

| Field | Detail |
|-------|--------|
| Provider | Office of the Registrar General & Census Commissioner, India |
| Coverage | All wards, Bengaluru Urban district, Karnataka |
| Granularity | Ward level |
| Format | Excel (.xlsx) |
| Licence | Open Government Data — free to use |

### Access Links

| Resource | URL |
|----------|-----|
| Official Census data portal | https://censusindia.gov.in/census.website/data/census-tables |
| Population Finder (interactive) | https://censusindia.gov.in/census.website/data/population-finder |
| Open Government Data Platform | https://www.data.gov.in/ |
| Bengaluru Urban district data (OGD) | https://www.data.gov.in/catalog/villagetown-wise-primary-census-abstract-2011-karnataka |

### How to Download (population — what we actually used)
The official censusindia.gov.in PCA tables are not available as clean machine-readable files for this purpose. We instead used a pre-extracted, directly-downloadable, public-domain mirror:

1. Go to https://data.opencity.in/dataset/bengaluru-census-2011
2. Download the **"Bengaluru Ward-wise Census Data 2011"** resource (CSV, ~16 KB, all 198 BBMP wards: Ward Num, Ward Name, Population, Male/Female, SC/ST, Assembly constituency)
3. Save as `data/raw/census_wards_2011.csv`

### How to Download (income/amenities — NOT used)
The H-series household amenities tables (vehicle ownership, internet access) referenced in earlier drafts of this doc are **not available as clean, directly-downloadable data** — only as scanned/complex multi-sheet Excel workbooks per district that aren't reasonably parseable. We did not extract real income data. The `income` field in the simulator is a **hand-estimated affluence/commercial-activity proxy**, clearly labelled as an estimate in `index.html` and the dashboard's source note — not a Census-derived figure.

### What Was Extracted
- Total population per ward (real) → averaged across mapped ward(s), min-max normalised 0–1 → `pop` index
- The 12 informal locality names used in the simulator (Koramangala, Indiranagar, HSR Layout, etc.) were mapped to specific BBMP ward numbers by hand. Full mapping and rationale:

| Zone | Ward(s) used | Mapping basis |
|------|-------------|----------------|
| Koramangala | 151 (Koramangala) | exact match |
| Indiranagar | 57 (C V Raman Nagar) | no ward literally named Indiranagar; same assembly constituency |
| HSR Layout | 174 (HSR Layout) | exact match |
| Whitefield | 83, 84, 149 (Kadugodi, Hagadur, Varthuru) | Whitefield spans multiple Mahadevapura wards, averaged |
| Marathahalli | 86 (Marathahalli) | exact match |
| Electronic City | 175, 190 (Bommanahalli, Mangammanapalya) | Electronic City itself is outside 2011 BBMP limits (KIADB/ELCITA-administered); nearest Hosur Road corridor wards used |
| Jayanagar | 153, 169, 170, 171, 178, 179 | Jayanagar-named + core constituency wards, excluding J P Nagar |
| JP Nagar | 177 (J P Nagar) | exact match |
| Hebbal | 18, 19, 20, 21, 22, 33, 34, 46 | all wards in 158-HEBBAL constituency, averaged |
| BTM Layout | 176 (BTM Layout) | exact match |
| Yelahanka | 1, 2, 3, 4 | all wards in 150-YELAHANKA constituency, averaged |
| Bannerghatta | 193 (Arakere) | Bannerghatta Road extends beyond BBMP limits; nearest ward used |

Reproducible: `node scripts/build_zone_population.js` regenerates `data/processed/zone_population.json`, whose `popIndex` per zone is what's embedded in `index.html`'s `ZONES` array.

**Honest finding:** using real population instead of guessed numbers reorders the zones. Koramangala — assumed highest in the original hand-typed version — is actually a small, commercially-oriented ward with comparatively low resident population; HSR Layout and Indiranagar's proxy ward are denser. Population density and "feels like a busy zone for home services" are not the same thing, which is itself a real limitation of using population as a demand proxy (see README's Limitations table).

---

## 3. Bengaluru Ward Boundaries (GeoJSON/TopoJSON)

**Used for:** Geographic reference for zone mapping (not directly rendered in current version; required if extending to a real map layer)

| Field | Detail |
|-------|--------|
| Provider | DataMeet / Maps of India |
| Coverage | 198 BBMP wards, Bengaluru |
| Format | GeoJSON, TopoJSON |
| Licence | Open Data Commons |

### Access Links

| Resource | URL |
|----------|-----|
| BBMP ward boundaries GeoJSON | https://github.com/datameet/Municipal_Spatial_Data/tree/master/Bangalore |
| Uber Movement ward IDs mapped to boundaries | https://movement.uber.com/ (download zone geometries alongside travel data) |

---

## 4. RedSeer Consulting — India Home Services Market Report (2023)

**Used for:** Service category demand profiles (AC repair, plumbing, cleaning, electrical hourly curves)

| Field | Detail |
|-------|--------|
| Provider | RedSeer Strategy Consultants |
| Coverage | India urban home services market |
| Access | Paid report (executive summary publicly available) |

### Access Links

| Resource | URL |
|----------|-----|
| RedSeer report overview | https://redseer.com/reports/ |
| Moneycontrol coverage of RedSeer home services data | https://www.moneycontrol.com |
| Urban Company investor presentation (category disclosures) | https://www.urbancompany.com/blog/newsroom |

### What Was Extracted
Published peak-hour data for service categories was used to shape the hourly demand curves. The key findings embedded in the model:
- **AC repair**: demand concentrated in 11 AM–4 PM window (heat-of-day peak)
- **Plumbing**: bimodal — morning discovery (8–10 AM) and evening (7–9 PM)
- **Cleaning**: concentrated morning bookings (8–11 AM), sharp drop post-noon
- **Electrical**: broad daytime demand, slight evening uptick

> Note: RedSeer's full report is behind a paywall. The curves in the simulator are derived from the publicly cited headline findings in their press releases and media coverage, cross-referenced with Urban Company's own disclosed peak-hour patterns in investor materials.

---

## 5. CRISIL — Home Services India Report (2022)

**Used for:** Secondary validation of service demand seasonality and market size benchmarks

| Field | Detail |
|-------|--------|
| Provider | CRISIL Research |
| Access | Subscription / publicly available summary |

### Access Links

| Resource | URL |
|----------|-----|
| CRISIL research portal | https://www.crisil.com/en/home/our-businesses/research/industry-research.html |

---

## 6. Urban Company — Public Disclosures

**Used for:** Validation of pricing baselines (₹599 base AC service), category mix, and operational context

| Resource | URL |
|----------|-----|
| Urban Company newsroom | https://www.urbancompany.com/blog/newsroom |
| Crunchbase profile (funding, scale disclosures) | https://www.crunchbase.com/organization/urbanclap |
| YourStory / Inc42 coverage (operational metrics) | https://yourstory.com, https://inc42.com |

---

## Marketplace mechanics (decision simulator) — modeled, not measured

The decision simulator's request/partner lifecycle (accept-probability vs. surge curve,
request expiry window, service duration, partner payout rate, relocation cost, base
price ₹599) are designed model parameters, not sourced from any dataset — no public
data on Urban Company's actual matching mechanics, commission structure, or partner
behavior exists. These are functionally the same kind of assumption as the original
surge-multiplier thresholds (also designed, not data-derived), now made explicit and
labeled "modeled" directly in the dashboard UI rather than implied to be measured.

---

## Attribution

When citing this project, use:

> Demand baseline: Uber Movement Bangalore 2019–2020 © Uber Technologies, Inc., https://movement.uber.com  
> Zone weights: Census of India 2011, Primary Census Abstract, Office of the Registrar General, https://censusindia.gov.in  
> Ward boundaries: DataMeet Municipal Spatial Data, https://github.com/datameet/Municipal_Spatial_Data  
> Service category profiles: RedSeer Home Services India 2023; Urban Company public disclosures
