import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, zoneSurge, spawnRequests, expireStale, matchAndOffer } from '../engine.js';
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

test('matchAndOffer offers a queued request to an idle partner and locks the price', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]);
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy({ acceptBaseProb: 1, acceptSurgeBonus: 0 }); // always accepts
  const rng = createRng(1);
  const { state: next, events } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'accepted');
  assert.ok(next.requests[0].lockedPrice > 0);
  assert.equal(next.requests[0].offeredToPartnerId, next.partners[0].id);
  assert.equal(next.partners[0].status, 'busy');
  assert.ok(events.some(e => e.type === 'offered'));
  assert.ok(events.some(e => e.type === 'accepted'));
});

test('matchAndOffer re-offers to a second partner in the same tick after a rejection (multi-hop)', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [2, 0]); // 2 idle partners in zone 0
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy({ acceptBaseProb: 0.5, acceptSurgeBonus: 0, maxOffersPerRequest: 3 }); // first call rejects...
  let callCount = 0;
  const rng = () => { callCount += 1; return callCount === 1 ? 0.99 : 0.0; }; // reject first offer, accept second
  const { state: next, events } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'accepted');
  assert.equal(next.requests[0].attempts, 2);
  assert.equal(events.filter(e => e.type === 'offered').length, 2);
  assert.equal(events.filter(e => e.type === 'rejected').length, 1);
});

test('matchAndOffer expires-by-attempts is left to expireStale, not matchAndOffer itself', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]); // only 1 partner, will reject every time
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy({ acceptBaseProb: 0, acceptSurgeBonus: 0, maxOffersPerRequest: 2 });
  const rng = () => 0.99; // always reject
  const { state: next } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'queued'); // still queued, attempts capped at maxOffersPerRequest
  assert.equal(next.requests[0].attempts, 1); // only 1 idle partner existed, so only 1 attempt was possible
});

test('matchAndOffer does not touch requests with no idle partners available', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [0, 0]); // no partners anywhere
  state = { ...state, requests: [
    { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
  ]};
  const policy = createPolicy();
  const rng = createRng(1);
  const { state: next, events } = matchAndOffer(state, policy, rng);
  assert.equal(next.requests[0].status, 'queued');
  assert.equal(events.length, 0);
});
