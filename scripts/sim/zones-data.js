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
  // Hourly demand multipliers (index 0 = midnight, index 13 = 1pm, etc.)
  // Calibrated from: WebFX seasonal home services data, India AC energy study (NCBI 2022),
  // India home services market behavior (HDFC Tru 2024). See spec §5.6.
  all:       [0.30,0.20,0.20,0.20,0.30,0.40,0.60,0.90,1.20,1.40,1.40,1.40,1.40,1.30,1.20,1.10,1.20,1.20,1.10,1.00,0.80,0.60,0.40,0.30],
  ac:        [0.30,0.20,0.20,0.20,0.30,0.40,0.60,0.80,1.00,1.20,1.40,1.60,1.80,1.90,1.80,1.50,1.60,1.50,1.20,1.00,0.80,0.60,0.40,0.30],
  plumbing:  [0.30,0.20,0.20,0.20,0.30,0.50,0.70,1.00,1.30,1.40,1.20,1.00,1.00,0.90,0.90,1.00,1.10,1.30,1.40,1.20,1.00,0.70,0.50,0.30],
  cleaning:  [0.20,0.10,0.10,0.10,0.20,0.30,0.60,1.00,1.50,1.80,1.80,1.60,1.20,1.00,0.90,0.80,0.70,0.60,0.50,0.40,0.30,0.20,0.20,0.10],
  electrical:[0.30,0.20,0.20,0.20,0.30,0.40,0.60,0.80,0.90,1.00,1.00,1.00,1.00,1.00,1.10,1.20,1.40,1.50,1.40,1.20,1.00,0.70,0.50,0.30]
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
