import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, zoneSurge, spawnRequests, expireStale } from '../engine.js';
import { createPolicy } from '../policy.js';
import { createRng } from '../rng.js';
import { resetEntityIds } from '../entities.js';

const ZONES = [
  { name: 'A', pop: 1, income: 1 },
  { name: 'B', pop: 0.2, income: 0.2 }
];

test('createInitialState builds zones with demand 0 and the right partner counts', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [3, 1]);
  assert.equal(state.tick, 0);
  assert.equal(state.zones.length, 2);
  assert.equal(state.zones[0].demand, 0);
  assert.equal(state.partners.length, 4);
  assert.equal(state.partners.filter(p => p.zoneIdx === 0).length, 3);
  assert.equal(state.partners.filter(p => p.zoneIdx === 1).length, 1);
});

test('zoneSurge returns 1.0 for zero demand', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy();
  assert.equal(zoneSurge(state, 0, policy), 1.0);
});

test('spawnRequests adds requests proportional to demand and updates zone demand', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ spawnRate: 10 });
  const rng = createRng(1);
  const { state: next, events } = spawnRequests(state, policy, 'all', null, rng, null);
  assert.ok(next.requests.length > 0);
  assert.equal(events.length, next.requests.length);
  assert.ok(events.every(e => e.type === 'spawned'));
  assert.ok(next.zones[0].demand > 0);
});

test('expireStale marks queued requests past maxWaitTicks as expired with a price/surge', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ maxWaitTicks: 2 });
  state = { ...state, tick: 5, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 1, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const { state: next, events } = expireStale(state, policy);
  assert.equal(next.requests[0].status, 'expired');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'expired');
  assert.ok(events[0].price > 0);
});

test('expireStale leaves fresh queued requests alone', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ maxWaitTicks: 5 });
  state = { ...state, tick: 2, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 1, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const { state: next, events } = expireStale(state, policy);
  assert.equal(next.requests[0].status, 'queued');
  assert.equal(events.length, 0);
});

test('expireStale also expires requests that exhausted maxOffersPerRequest', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [3, 1]);
  const policy = createPolicy({ maxWaitTicks: 100, maxOffersPerRequest: 2 });
  state = { ...state, tick: 2, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 1, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 2 }
  ]};
  const { state: next } = expireStale(state, policy);
  assert.equal(next.requests[0].status, 'expired');
});
