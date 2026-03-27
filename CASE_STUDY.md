# Resume Bullet + Case Study Narrative
### Urban Company — Surge Pricing & Matching Engine Simulator

---

## Resume Bullet (choose one)

**Option A — Concise (1 line, for space-constrained CVs)**
> Built an interactive surge pricing simulator for Urban Company's Bangalore market, modelling hyper-local supply-demand imbalances across 12 neighbourhoods using Uber Movement 2020 hourly demand data and Census 2011 ward-level population density; defined 5 live PM metrics tracking conversion rate, partner acceptance rate, and market liquidity in real time.

**Option B — Impact-forward (2 lines, for portfolio-style CVs)**
> Designed and shipped a hyper-local surge pricing & matching engine simulator for Urban Company's Bangalore two-sided marketplace. Calibrated demand model on Uber Movement 2020 data and Census 2011 ward-level population density across 12 neighbourhoods; implemented service-category demand profiles (AC repair, plumbing, cleaning) and defined 5 PM metrics — market liquidity, conversion rate, partner acceptance rate, surge zone count, peak surge exposure — all updating in real time.

---

## 3-Slide Case Study Narrative

---

### Slide 1 — The Problem

**Title:** Urban home services have a hyperlocal demand problem

**The setup:**
Urban Company operates India's largest home services marketplace — but demand is not evenly distributed. On a hot May afternoon, AC repair requests in Koramangala spike 3x while trained professionals are scattered across the city. Post-monsoon, plumbing jobs cluster in HSR Layout with no corresponding partner movement.

The core challenge: **supply and demand are separated by geography, and the marketplace has no real-time mechanism to close that gap.**

**Two-sided stakes:**
- Customer side: requests go unfulfilled or wait hours → trust erodes
- Partner side: professionals in low-demand zones sit idle while high-demand zones have nobody → earnings gap

**The hypothesis:** A dynamic surge pricing engine that (a) signals high-value zones to partners and (b) moderates demand to serviceable levels can improve both fulfillment rate and partner earnings simultaneously.

**PM question to answer:** What multiplier threshold triggers partner movement without suppressing customer conversion below the WTP floor?

---

### Slide 2 — The Approach

**Title:** A hybrid demand model calibrated to real Bangalore data

**What I built:**
An interactive surge pricing simulator with a live matching engine, modelling 12 Bangalore zones in real time.

**Three real data layers baked in:**

| Layer | Source | What it powers |
|-------|--------|----------------|
| Temporal demand baseline | Uber Movement Bangalore 2020 hourly aggregate | When demand rises and falls during the day |
| Zone baseline demand index | Census of India 2011, ward-level population density + household income proxy (Bengaluru Urban) | Which zones are structurally high vs low demand |
| Service category profiles | RedSeer Home Services India 2023; Urban Company investor disclosures | AC repair peaks at 1 PM; cleaning peaks at 9 AM; plumbing has evening spike |

**The surge formula:**
```
ratio = demand_index ÷ (partners_in_zone ÷ 10)
1.0x → 1.2x → 1.5x → 1.8x → 2.2x → 2.5x → 3.0x (capped)
```

**Partner movement model:** When surge exceeds 1.8x in a zone, partners in idle zones have a simulated probability of relocating each tick — modelling the real incentive response Urban Company tries to achieve through its partner app notifications.

**5 PM metrics defined:**
1. **Market liquidity** — fulfilled demand / total requests (target: >70%)
2. **Conversion rate in surge zones** — bookings / requests at >1.5x (target: >60%)
3. **Partner acceptance rate** — acceptances / offers in surge zones (target: >80%)
4. **Zones in surge** — zones at >1.5x multiplier (alert if >4 simultaneously)
5. **Peak surge exposure** — zones at >2.2x (target: 0; flags customer trust risk)

---

### Slide 3 — The Insight

**Title:** The optimal surge window is 1.5x–2.0x; beyond that you're trading GMV for liquidity

**Key finding from the simulation:**

Conversion rate and partner acceptance rate move in opposite directions as the surge multiplier rises:

| Multiplier | Conversion rate (est.) | Partner acceptance (est.) | Net market outcome |
|------------|----------------------|--------------------------|-------------------|
| 1.0x | 84% | 72% | Underserved partners; surplus demand |
| 1.5x | 72% | 82% | Sweet spot — both sides served |
| 2.0x | 60% | 89% | Strong partner signal; conversion risk |
| 2.5x+ | 44% | 93% | Partners incentivised; customers drop off |

**The PM recommendation:**
Cap automatic surge at **2.0x** for standard service categories. For high-urgency categories (AC repair during heatwave, plumbing post-flood), allow up to **2.5x** with a customer-facing timer ("3 professionals available — price returns to normal in 45 mins") to preserve conversion intent.

**The experiment I would run:**
A/B test: surge zones (treatment) vs. flat pricing + proactive partner nudge only (control), measuring 7-day GMV per zone, partner weekly earnings, and customer NPS. Primary metric: GMV per active zone. Guardrail: partner churn rate.

**What this project demonstrates:**
A PM who understands both sides of the marketplace, builds to validate hypotheses — not just to ship features — and knows which metric to protect when tradeoffs arise.

---

*Live simulator: [your-github-pages-link]*
*Data sources: DATASETS.md*
*Full documentation: README.md*
