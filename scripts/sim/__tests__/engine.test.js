import test from 'node:test';
import assert from 'node:assert/strict';
import { lerpCurve, createInitialState, zoneSurge, spawnRequests, expireStale, matchAndOffer, customerAbandon } from '../engine.js';
import { createPolicy } from '../policy.js';
import { createRng } from '../rng.js';
import { resetEntityIds } from '../entities.js';

const ZONES = [
  { name: 'A', pop: 1, income: 1 },
  { name: 'B', pop: 0.2, income: 0.2 }
];

test('lerpCurve: exact control-point match returns that y value', () => {
  const curve = [[1.0, 0.55], [1.5, 0.70], [3.0, 0.92]];
  assert.equal(lerpCurve(curve, 1.0), 0.55);
  assert.equal(lerpCurve(curve, 1.5), 0.70);
  assert.equal(lerpCurve(curve, 3.0), 0.92);
});

test('lerpCurve: interpolates linearly between control points', () => {
  const curve = [[1.0, 0.55], [1.5, 0.70], [3.0, 0.92]];
  const mid = lerpCurve(curve, 1.25); // midpoint of [1.0,0.55] and [1.5,0.70]
  assert.ok(Math.abs(mid - 0.625) < 0.0001, `expected 0.625 got ${mid}`);
});

test('lerpCurve: below minimum clamps to first y value', () => {
  const curve = [[1.0, 0.55], [3.0, 0.92]];
  assert.equal(lerpCurve(curve, 0.5), 0.55);
});

test('lerpCurve: above maximum clamps to last y value', () => {
  const curve = [[1.0, 0.55], [3.0, 0.92]];
  assert.equal(lerpCurve(curve, 5.0), 0.92);
});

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
  const policy = createPolicy();
  const rng = () => 0.0; // 0.0 < 0.55 at 1.0x → always accepts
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
  const policy = createPolicy({ maxOffersPerRequest: 3 });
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
  const policy = createPolicy({ maxOffersPerRequest: 2 });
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

import { completeJobs, relocatePartners, tick } from '../engine.js';

test('completeJobs fulfills an accepted request once its partner reaches busyUntilTick', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]);
  const partnerId = state.partners[0].id;
  state = {
    ...state,
    tick: 4,
    partners: [{ ...state.partners[0], status: 'busy', busyUntilTick: 4 }],
    requests: [{ id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'accepted', offeredToPartnerId: partnerId, lockedPrice: 750, attempts: 1 }]
  };
  const { state: next, events } = completeJobs(state, createPolicy());
  assert.equal(next.requests[0].status, 'fulfilled');
  assert.equal(next.partners[0].status, 'idle');
  assert.equal(next.partners[0].busyUntilTick, null);
  assert.deepEqual(events, [{ type: 'fulfilled', zoneIdx: 0, price: 750, surge: 1.0 }]);
});

test('completeJobs leaves an accepted request alone if its partner is still busy', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 0]);
  const partnerId = state.partners[0].id;
  state = {
    ...state,
    tick: 2,
    partners: [{ ...state.partners[0], status: 'busy', busyUntilTick: 4 }],
    requests: [{ id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'accepted', offeredToPartnerId: partnerId, lockedPrice: 700, attempts: 1 }]
  };
  const { state: next, events } = completeJobs(state, createPolicy());
  assert.equal(next.requests[0].status, 'accepted');
  assert.equal(next.partners[0].status, 'busy');
  assert.equal(events.length, 0);
});

test('relocatePartners moves an idle partner from a low-surge zone to the highest-surge zone and charges a cost', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 1]);
  state = { ...state, zones: [{ ...state.zones[0], demand: 0 }, { ...state.zones[1], demand: 1 }] };
  const policy = createPolicy({ relocationStrength: 1, relocationThreshold: 0.1, relocationCostRate: 0.1 });
  const rng = createRng(1);
  const { state: next, events } = relocatePartners(state, policy, rng);
  const movedPartner = next.partners.find(p => p.id === state.partners[0].id);
  assert.equal(movedPartner.zoneIdx, 1);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'relocated');
  assert.ok(events[0].cost > 0);
});

test('relocatePartners does nothing when no zone is above relocationThreshold', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [1, 1]);
  const policy = createPolicy({ relocationThreshold: 10 });
  const rng = createRng(1);
  const { state: next, events } = relocatePartners(state, policy, rng);
  assert.deepEqual(next.partners.map(p => p.zoneIdx), state.partners.map(p => p.zoneIdx));
  assert.equal(events.length, 0);
});

test('tick composes the full pipeline and advances the clock and tick counter', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [4, 4]);
  const policy = createPolicy();
  const rng = createRng(99);
  const { state: next, events, snapshot } = tick(state, policy, 'all', null, rng, rng, null);
  assert.equal(next.tick, 1);
  assert.equal(next.simMin, state.simMin + 4);
  assert.ok(Array.isArray(events));
  assert.equal(typeof snapshot.busyPartners, 'number');
  assert.equal(snapshot.totalPartners, 8);
});

test('tick wraps simMin back to 6am at the end of the day, like the original simulator', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [4, 4]);
  state = { ...state, simMin: 24 * 60 - 2 };
  const policy = createPolicy();
  const rng = createRng(99);
  const { state: next } = tick(state, policy, 'all', null, rng, rng, null);
  assert.equal(next.simMin, 6 * 60);
});

test('tick prunes terminal requests older than 10 ticks to bound memory growth', () => {
  resetEntityIds();
  let state = createInitialState(ZONES, [2, 2]);
  state = { ...state, tick: 20, requests: [
    { id: 'old', zoneIdx: 0, createdAtTick: 1, status: 'fulfilled', offeredToPartnerId: null, lockedPrice: 599, attempts: 1 },
    { id: 'recent', zoneIdx: 0, createdAtTick: 19, status: 'fulfilled', offeredToPartnerId: null, lockedPrice: 599, attempts: 1 }
  ]};
  const policy = createPolicy({ spawnRate: 0 });
  const rng = createRng(1);
  const { state: next } = tick(state, policy, 'all', null, rng, rng, null);
  assert.ok(!next.requests.some(r => r.id === 'old'));
  assert.ok(next.requests.some(r => r.id === 'recent'));
});

test('the sweet-spot surgeCap (2.0x) produces higher GMV than a too-low cap (1.2x)', () => {
  resetEntityIds();
  const runFor = (surgeCap, ticks) => {
    let state = createInitialState(ZONES, [3, 3]);
    const policy = createPolicy({ surgeCap });
    const rng = createRng(123);
    let gmv = 0;
    for (let i = 0; i < ticks; i++) {
      const result = tick(state, policy, 'all', null, rng, rng, null);
      state = result.state;
      gmv += result.events.filter(e => e.type === 'fulfilled').reduce((s, e) => s + e.price, 0);
    }
    return gmv;
  };
  const sweetSpotGmv = runFor(2.0, 30);
  const tooLowGmv = runFor(1.2, 30);
  assert.ok(sweetSpotGmv >= tooLowGmv, `sweet spot GMV ${sweetSpotGmv} should exceed too-low cap GMV ${tooLowGmv}`);
});

test('spawnRequests generates fewer requests in a high-surge zone than a flat-pricing zone', () => {
  resetEntityIds();
  const ZONES2 = [{ name: 'A', pop: 1, income: 1 }];
  const highSurgeState = createInitialState(ZONES2, [0]); // 0 partners → demand/supply ratio → high surge
  const highSurgeState2 = { ...highSurgeState, zones: [{ ...highSurgeState.zones[0], demand: 1 }] };
  const flatPolicy = createPolicy({ flatPricing: true, spawnRate: 10 });
  const surgePolicy = createPolicy({ flatPricing: false, spawnRate: 10 });
  const rng = createRng(42);
  const { state: flatNext } = spawnRequests(highSurgeState2, flatPolicy, 'all', null, rng, null);
  const rng2 = createRng(42);
  const { state: surgeNext } = spawnRequests(highSurgeState2, surgePolicy, 'all', null, rng2, null);
  // Flat pricing: suppression = 1.0 (no surge). Surge pricing: suppression < 1.0 when demand high.
  // With 0 partners and high demand, surge lane generates fewer requests.
  assert.ok(flatNext.requests.length >= surgeNext.requests.length);
});

test('customerAbandon removes queued requests whose WTP rng check fails', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [0, 0]); // no partners, demand=0
  const policy = createPolicy();
  const stateWithReqs = {
    ...state,
    requests: [
      { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
    ]
  };
  // rng always returns 0.99 → 0.99 > WTP_CURVE[1.0x]=0.86 → customer abandons
  const { state: next, events } = customerAbandon(stateWithReqs, policy, () => 0.99);
  assert.equal(next.requests[0].status, 'abandoned');
  assert.equal(events[0].type, 'abandoned');
  assert.ok(events[0].price > 0);
});

test('customerAbandon keeps queued requests when rng is below WTP threshold', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [0, 0]);
  const policy = createPolicy();
  const stateWithReqs = {
    ...state,
    requests: [
      { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'queued', offeredToPartnerId: null, lockedPrice: null, attempts: 0 }
    ]
  };
  // rng always returns 0.0 → 0.0 < WTP_CURVE[1.0x]=0.86 → customer stays
  const { state: next, events } = customerAbandon(stateWithReqs, policy, () => 0.0);
  assert.equal(next.requests[0].status, 'queued');
  assert.equal(events.length, 0);
});

test('customerAbandon does not touch non-queued requests', () => {
  resetEntityIds();
  const state = createInitialState(ZONES, [0, 0]);
  const policy = createPolicy();
  const stateWithReqs = {
    ...state,
    requests: [
      { id: 'r0', zoneIdx: 0, createdAtTick: 0, status: 'accepted', offeredToPartnerId: null, lockedPrice: 750, attempts: 1 },
      { id: 'r1', zoneIdx: 0, createdAtTick: 0, status: 'fulfilled', offeredToPartnerId: null, lockedPrice: 750, attempts: 1 }
    ]
  };
  const { state: next, events } = customerAbandon(stateWithReqs, policy, () => 0.99);
  assert.equal(next.requests[0].status, 'accepted');   // untouched
  assert.equal(next.requests[1].status, 'fulfilled');  // untouched
  assert.equal(events.length, 0);
});
