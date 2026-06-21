import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, applyScenario } from '../scenarios.js';
import { createPolicy } from '../policy.js';

test('unknown scenario key returns the policy unchanged with no event or override', () => {
  const policy = createPolicy();
  const result = applyScenario('nope', policy, 5, 0);
  assert.equal(result.policy, policy);
  assert.equal(result.eventKey, null);
  assert.equal(result.demandOverride, null);
});

test('monsoon halves relocationStrength and sets the rain event while active', () => {
  const policy = createPolicy({ relocationStrength: 0.5 });
  const result = applyScenario('monsoon', policy, 10, 0);
  assert.equal(result.policy.relocationStrength, 0.25);
  assert.equal(result.eventKey, 'rain');
});

test('monsoon expires after its duration and stops affecting the policy', () => {
  const policy = createPolicy({ relocationStrength: 0.5 });
  const result = applyScenario('monsoon', policy, SCENARIOS.monsoon.durationTicks + 1, 0);
  assert.equal(result.policy, policy);
  assert.equal(result.eventKey, null);
});

test('concert produces a demandOverride targeting its spike zone while active, no policy change', () => {
  const policy = createPolicy();
  const result = applyScenario('concert', policy, SCENARIOS.concert.startTick + 5, SCENARIOS.concert.startTick);
  assert.equal(result.policy, policy);
  assert.equal(result.demandOverride.zoneIdx, SCENARIOS.concert.spikeZoneIdx);
  assert.equal(result.demandOverride.boost, SCENARIOS.concert.spikeBoost);
});

test('concert produces no override before it starts or after it ends', () => {
  const policy = createPolicy();
  const before = applyScenario('concert', policy, 5, 10); // simTick 5 is before scenarioStartTick 10
  assert.equal(before.demandOverride, null);
  const after = applyScenario('concert', policy, 10 + SCENARIOS.concert.durationTicks, 10);
  assert.equal(after.demandOverride, null);
});
