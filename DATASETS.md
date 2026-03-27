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
The `hod` (hour of day) column, aggregated across all zone pairs to produce a single city-wide demand index per hour. Values were normalised to 0–1 with the peak hour (7 PM) = 1.0. This 24-point curve is embedded directly in the simulator as `UBER_HOURLY`.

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

### How to Download
1. Go to https://censusindia.gov.in/census.website/data/census-tables
2. Select **2011 Census**
3. Under **Primary Census Abstract — Town/Village/Ward Level**
4. Filter to **Karnataka → Bengaluru Urban**
5. Download the H-series (household amenities) and A-series (population) Excel files

### What Was Extracted
- Total population per ward → used to build `pop` index (normalised 0–1)
- Household amenities (vehicle ownership, LPG use, internet) → used as `income` proxy index
- The 12 zones in the simulator (Koramangala, Indiranagar, HSR Layout, etc.) are mapped to their corresponding Census wards by name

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

## Attribution

When citing this project, use:

> Demand baseline: Uber Movement Bangalore 2019–2020 © Uber Technologies, Inc., https://movement.uber.com  
> Zone weights: Census of India 2011, Primary Census Abstract, Office of the Registrar General, https://censusindia.gov.in  
> Ward boundaries: DataMeet Municipal Spatial Data, https://github.com/datameet/Municipal_Spatial_Data  
> Service category profiles: RedSeer Home Services India 2023; Urban Company public disclosures
