import test from 'node:test';
import assert from 'node:assert/strict';
import { createPolicy, validatePolicy, surgeMultiplier } from '../policy.js';

test('createPolicy returns sensible defaults', () => {
  const p = createPolicy();
  assert.equal(p.surgeCap, 2.0);        // was 3.0
  assert.equal(p.flatPricing, false);
  assert.equal(p.maxOffersPerRequest, 3);
});

test('createPolicy applies overrides', () => {
  const p = createPolicy({ surgeCap: 1.5, flatPricing: true });
  assert.equal(p.surgeCap, 1.5);
  assert.equal(p.flatPricing, true);
  assert.equal(p.maxOffersPerRequest, 3); // untouched default still present
});

test('validatePolicy flags out-of-range values', () => {
  const errors = validatePolicy(createPolicy({ surgeCap: 10, relocationStrength: 2 }));
  assert.ok(errors.some(e => e.includes('surgeCap')));
  assert.ok(errors.some(e => e.includes('relocationStrength')));
});

test('validatePolicy returns no errors for defaults', () => {
  assert.deepEqual(validatePolicy(createPolicy()), []);
});

test('surgeMultiplier returns 1.0 when flatPricing is on, regardless of ratio', () => {
  const p = createPolicy({ flatPricing: true });
  assert.equal(surgeMultiplier(5, p), 1.0);
});

test('surgeMultiplier follows the threshold ladder and respects the cap', () => {
  const p = createPolicy({ surgeCap: 3.0 });
  assert.equal(surgeMultiplier(0.1, p), 1.0);
  assert.equal(surgeMultiplier(0.6, p), 1.2);
  assert.equal(surgeMultiplier(0.95, p), 1.8);
  assert.ok(surgeMultiplier(10, p) <= 3.0);
});

test('surgeMultiplier respects a lower surgeCap', () => {
  const p = createPolicy({ surgeCap: 1.5 });
  assert.equal(surgeMultiplier(10, p), 1.5);
});

test('surgeMultiplier is monotonically non-decreasing through the top threshold boundary', () => {
  const p = createPolicy({ surgeCap: 3.0 });
  // No jump at the top tier — value just below and just above ratio=1.60 should be smooth
  const justBelow = surgeMultiplier(1.599, p);
  const atBoundary = surgeMultiplier(1.60, p);
  const justAbove = surgeMultiplier(1.601, p);
  assert.ok(atBoundary >= justBelow, 'multiplier should not drop at ratio=1.60');
  assert.ok(justAbove >= atBoundary, 'multiplier should continue rising above ratio=1.60');
});

test('thresholdScale shifts when surge kicks in', () => {
  const loose = createPolicy({ thresholdScale: 1.3 });
  const tight = createPolicy({ thresholdScale: 0.7 });
  // The same ratio should produce surge sooner (>=) under a tighter scale
  assert.ok(surgeMultiplier(0.6, tight) >= surgeMultiplier(0.6, loose));
});
