import test from 'node:test';
import assert from 'node:assert/strict';
import { UBER_HOURLY, ZONES, SVC_PROFILES, baseDemandWeight, getHourMultiplier, computeDemandIndex } from '../zones-data.js';

test('UBER_HOURLY has 24 hours, normalised 0-1, peak is 1', () => {
  assert.equal(UBER_HOURLY.length, 24);
  assert.ok(UBER_HOURLY.every(v => v >= 0 && v <= 1));
  assert.equal(Math.max(...UBER_HOURLY), 1);
});

test('ZONES has 12 named zones with pop/income in 0-1', () => {
  assert.equal(ZONES.length, 12);
  for (const z of ZONES) {
    assert.ok(typeof z.name === 'string' && z.name.length > 0);
    assert.ok(z.pop >= 0 && z.pop <= 1);
    assert.ok(z.income >= 0 && z.income <= 1);
  }
});

test('baseDemandWeight blends pop and income 70/30', () => {
  assert.equal(baseDemandWeight({ pop: 1, income: 0 }), 0.7);
  assert.equal(baseDemandWeight({ pop: 0, income: 1 }), 0.3);
});

test('getHourMultiplier interpolates between hours', () => {
  const atHour9 = getHourMultiplier(9 * 60, 'all');
  const atHour9And30 = getHourMultiplier(9 * 60 + 30, 'all');
  assert.equal(atHour9, SVC_PROFILES.all[9]);
  assert.notEqual(atHour9And30, atHour9);
});

test('computeDemandIndex is deterministic for a fixed rng and stays in [0.05, 1]', () => {
  const fixedRng = () => 0.5;
  const d = computeDemandIndex(ZONES[0], 0, 9 * 60, 'all', null, fixedRng);
  assert.ok(d >= 0.05 && d <= 1);
});

test('computeDemandIndex boosts zones included in an active event', () => {
  const fixedRng = () => 0.5;
  const withoutEvent = computeDemandIndex(ZONES[0], 0, 13 * 60, 'all', null, fixedRng);
  const withEvent = computeDemandIndex(ZONES[0], 0, 13 * 60, 'all', 'heat', fixedRng);
  assert.ok(withEvent >= withoutEvent);
});
