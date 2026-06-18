// Builds data/processed/uber_hourly.json from the raw Uber Movement Bangalore
// HourlyAggregate CSVs in data/raw/ (sourceid,dstid,hod,mean_travel_time,...).
//
// Source: https://github.com/syedmisbah/Uber-movement-bangalore-dataset
// (mirror of the discontinued movement.uber.com public dataset)
//
// Method: mean_travel_time is averaged across every origin-destination ward
// pair for each hour-of-day (hod 0-23), pooling all four 2018 quarters.
// Higher average travel time = more congestion = a proxy for higher city-wide
// trip demand at that hour. This is a proxy, not a literal trip-count metric
// (Uber Movement does not publish trip volumes, only travel times).
const fs = require('fs');
const path = require('path');

const RAW_DIR = path.join(__dirname, '..', 'data', 'raw');
const OUT = path.join(__dirname, '..', 'data', 'processed', 'uber_hourly.json');

const files = fs.readdirSync(RAW_DIR).filter(f => /^bangalore-2018-q\d-hourly\.csv$/.test(f));
if (files.length === 0) throw new Error('No raw Uber CSVs found in data/raw/');

const sums = new Array(24).fill(0);
const counts = new Array(24).fill(0);

for (const file of files) {
  const full = path.join(RAW_DIR, file);
  const data = fs.readFileSync(full, 'utf8');
  let lineStart = data.indexOf('\n') + 1; // skip header
  const len = data.length;
  while (lineStart < len) {
    let lineEnd = data.indexOf('\n', lineStart);
    if (lineEnd === -1) lineEnd = len;
    const line = data.slice(lineStart, lineEnd);
    lineStart = lineEnd + 1;
    if (!line) continue;
    // sourceid,dstid,hod,mean_travel_time,...
    const c1 = line.indexOf(',');
    const c2 = line.indexOf(',', c1 + 1);
    const c3 = line.indexOf(',', c2 + 1);
    const c4 = line.indexOf(',', c3 + 1);
    const hod = +line.slice(c2 + 1, c3);
    const mtt = +line.slice(c3 + 1, c4 === -1 ? line.length : c4);
    if (hod >= 0 && hod < 24 && !Number.isNaN(mtt)) {
      sums[hod] += mtt;
      counts[hod] += 1;
    }
  }
  console.log(`processed ${file}`);
}

const avgByHour = sums.map((s, i) => s / counts[i]);
const max = Math.max(...avgByHour);
const min = Math.min(...avgByHour);
const normalised = avgByHour.map(v => +((v - min) / (max - min)).toFixed(3));

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({
  source: 'Uber Movement Bangalore, 2018 Q1-Q4, HourlyAggregate (mirror: syedmisbah/Uber-movement-bangalore-dataset)',
  method: 'mean_travel_time averaged across all ward-pairs per hour-of-day, pooled across 4 quarters of 2018, min-max normalised 0-1',
  rowsPerHour: counts,
  avgTravelTimeSeconds: avgByHour.map(v => +v.toFixed(2)),
  normalised
}, null, 2));

console.log('Wrote', OUT);
console.log('Normalised 24h curve:', normalised);
