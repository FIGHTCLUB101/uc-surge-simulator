// Builds data/processed/zone_population.json from data/raw/census_wards_2011.csv
// (Bengaluru BBMP ward-level Census 2011 population, via data.opencity.in,
// original source Census of India / Registrar General).
//
// The simulator's 12 "neighbourhoods" are informal locality names, not
// official 1-to-1 BBMP wards. Where no ward carries the exact locality name,
// the nearest/most representative ward(s) in that area's assembly
// constituency are used instead -- this is an approximation and is flagged
// per zone below. Electronic City in particular sits outside the 2011 BBMP
// ward boundaries (administered separately under KIADB/ELCITA), so its
// figure is the closest BBMP ward on the same Hosur Road corridor, not a
// direct measurement of Electronic City itself.
const fs = require('fs');
const path = require('path');

const RAW = path.join(__dirname, '..', 'data', 'raw', 'census_wards_2011.csv');
const OUT = path.join(__dirname, '..', 'data', 'processed', 'zone_population.json');

const lines = fs.readFileSync(RAW, 'utf8').trim().split('\n');
const header = lines[0].split(',');
const idx = {
  num: header.indexOf('Ward Num'),
  name: header.indexOf('Ward Name'),
  pop: header.indexOf('Population')
};
const wards = lines.slice(1).map(l => {
  const c = l.split(',');
  return { num: +c[idx.num], name: c[idx.name], pop: +c[idx.pop] };
});
const byNum = n => wards.find(w => w.num === n);

// zone -> ward numbers + how the mapping was decided
const ZONE_WARD_MAP = {
  'Koramangala':      { wards: [151], note: 'exact ward match' },
  'Indiranagar':       { wards: [57], note: 'no ward literally named Indiranagar; locality sits in C.V. Raman Nagar ward (57), same assembly constituency' },
  'HSR Layout':        { wards: [174], note: 'exact ward match' },
  'Whitefield':        { wards: [83, 84, 149], note: 'Whitefield spans multiple Mahadevapura wards (Kadugodi, Hagadur, Varthuru); averaged' },
  'Marathahalli':      { wards: [86], note: 'exact ward match' },
  'Electronic City':   { wards: [175, 190], note: 'approximation -- Electronic City itself is outside 2011 BBMP ward limits (KIADB/ELCITA administered); nearest Hosur Road corridor wards used' },
  'Jayanagar':         { wards: [153, 169, 170, 171, 178, 179], note: 'Jayanagar-named + core 173-JAYANAGAR constituency wards, excluding the separately-zoned J P Nagar ward' },
  'JP Nagar':          { wards: [177], note: 'exact ward match (J P Nagar)' },
  'Hebbal':            { wards: [18, 19, 20, 21, 22, 33, 34, 46], note: 'all wards in 158-HEBBAL assembly constituency, averaged' },
  'BTM Layout':        { wards: [176], note: 'exact ward match' },
  'Yelahanka':         { wards: [1, 2, 3, 4], note: 'all wards in 150-YELAHANKA assembly constituency, averaged' },
  'Bannerghatta':      { wards: [193], note: 'approximation -- Bannerghatta Road extends beyond BBMP limits; nearest ward (Arakere) used' }
};

const result = {};
for (const [zone, cfg] of Object.entries(ZONE_WARD_MAP)) {
  const matched = cfg.wards.map(byNum);
  const missing = cfg.wards.filter((n, i) => !matched[i]);
  if (missing.length) throw new Error(`${zone}: ward(s) not found: ${missing}`);
  const totalPop = matched.reduce((a, w) => a + w.pop, 0) / matched.length; // avg pop per matched ward
  result[zone] = {
    wardNumbers: cfg.wards,
    wardNames: matched.map(w => w.name),
    note: cfg.note,
    avgWardPopulation: Math.round(totalPop)
  };
}

const maxPop = Math.max(...Object.values(result).map(r => r.avgWardPopulation));
const minPop = Math.min(...Object.values(result).map(r => r.avgWardPopulation));
for (const zone of Object.keys(result)) {
  result[zone].popIndex = +((result[zone].avgWardPopulation - minPop) / (maxPop - minPop)).toFixed(3);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({
  source: 'Census of India 2011, BBMP ward-level population (via data.opencity.in "Bengaluru Ward-wise Census Data 2011")',
  method: 'avg population of mapped ward(s) per zone, min-max normalised 0-1 across the 12 zones',
  zones: result
}, null, 2));

console.log('Wrote', OUT);
console.log(JSON.stringify(result, null, 2));
