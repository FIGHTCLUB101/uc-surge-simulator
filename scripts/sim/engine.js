// scripts/sim/engine.js
import { createPartner } from './entities.js';
import { computeDemandIndex } from './zones-data.js';
import { surgeMultiplier } from './policy.js';

// Illustrative elasticity curves — not sourced from measured data. See spec §5.4, §5.5, §5.8.
const ACCEPTANCE_CURVE = [
  [1.0, 0.55], [1.2, 0.62], [1.5, 0.70],
  [1.8, 0.78], [2.2, 0.88], [3.0, 0.92]
];

const WTP_CURVE = [
  [1.0, 0.86], [1.2, 0.78], [1.5, 0.68],
  [1.8, 0.57], [2.0, 0.48], [2.5, 0.34], [3.0, 0.22]
];

const DEMAND_SUPPRESSION_CURVE = [
  [1.0, 1.00], [1.2, 0.97], [1.5, 0.92],
  [1.8, 0.85], [2.0, 0.78], [2.5, 0.65], [3.0, 0.50]
];

export function lerpCurve(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  if (x >= curve[curve.length - 1][0]) return curve[curve.length - 1][1];
  for (let i = 0; i < curve.length - 1; i++) {
    const [x0, y0] = curve[i];
    const [x1, y1] = curve[i + 1];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return curve[curve.length - 1][1];
}

export function createInitialState(zones, partnersPerZone) {
  return {
    tick: 0,
    simMin: 9 * 60,
    zones: zones.map(z => ({ ...z, demand: 0 })),
    requests: [],
    partners: zones.flatMap((z, zi) =>
      Array.from({ length: partnersPerZone[zi] }, () => createPartner({ zoneIdx: zi }))
    )
  };
}

export function zoneSurge(state, zoneIdx, policy) {
  const zone = state.zones[zoneIdx];
  const partnerCount = state.partners.filter(p => p.zoneIdx === zoneIdx).length;
  const ratio = zone.demand / Math.max(0.5, partnerCount / 10);
  return surgeMultiplier(ratio, policy);
}

export function spawnRequests(state, policy, svcKey, activeEventKey, rng, demandOverride) {
  const newRequests = [];
  const newZones = state.zones.map((zone, zi) => {
    let demand = computeDemandIndex(zone, zi, state.simMin, svcKey, activeEventKey, rng);
    if (demandOverride && demandOverride.zoneIdx === zi) {
      demand = Math.min(1.0, demand + demandOverride.boost);
    }
    const surge = zoneSurge(state, zi, policy);
    const suppression = lerpCurve(DEMAND_SUPPRESSION_CURVE, surge);
    const count = Math.round(demand * policy.spawnRate * suppression);
    for (let k = 0; k < count; k++) {
      newRequests.push({
        id: `r${state.tick}_${zi}_${k}`,
        zoneIdx: zi,
        createdAtTick: state.tick,
        status: 'queued',
        offeredToPartnerId: null,
        lockedPrice: null,
        attempts: 0
      });
    }
    return { ...zone, demand };
  });
  return {
    state: { ...state, zones: newZones, requests: [...state.requests, ...newRequests] },
    events: newRequests.map(r => ({ type: 'spawned', zoneIdx: r.zoneIdx }))
  };
}

export function customerAbandon(state, policy, rng) {
  const events = [];
  const requests = state.requests.map(r => {
    if (r.status !== 'queued') return r;
    const surge = zoneSurge(state, r.zoneIdx, policy);
    if (rng() > lerpCurve(WTP_CURVE, surge)) {
      const price = r.lockedPrice ?? policy.basePrice * surge;
      events.push({ type: 'abandoned', zoneIdx: r.zoneIdx, price, surge });
      return { ...r, status: 'abandoned' };
    }
    return r;
  });
  return { state: { ...state, requests }, events };
}

export function expireStale(state, policy) {
  const events = [];
  const requests = state.requests.map(r => {
    if (r.status !== 'queued') return r;
    const tooOld = state.tick - r.createdAtTick >= policy.maxWaitTicks;
    const tooManyAttempts = r.attempts >= policy.maxOffersPerRequest;
    if (tooOld || tooManyAttempts) {
      const surge = zoneSurge(state, r.zoneIdx, policy);
      const price = r.lockedPrice ?? policy.basePrice * surge;
      events.push({ type: 'expired', zoneIdx: r.zoneIdx, price, surge });
      return { ...r, status: 'expired' };
    }
    return r;
  });
  return { state: { ...state, requests }, events };
}

export function matchAndOffer(state, policy, rng) {
  const events = [];
  const requests = state.requests.map(r => ({ ...r }));
  const partners = state.partners.map(p => ({ ...p }));

  for (let zi = 0; zi < state.zones.length; zi++) {
    const surge = zoneSurge(state, zi, policy);
    const queued = requests
      .filter(r => r.zoneIdx === zi && r.status === 'queued')
      .sort((a, b) => a.createdAtTick - b.createdAtTick);

    for (const req of queued) {
      const tried = new Set();
      while (req.status === 'queued' && req.attempts < policy.maxOffersPerRequest) {
        const partner = partners.find(p => p.zoneIdx === zi && p.status === 'idle' && !tried.has(p.id));
        if (!partner) break;
        tried.add(partner.id);
        req.attempts += 1;
        if (req.lockedPrice == null) req.lockedPrice = policy.basePrice * surge;
        events.push({ type: 'offered', zoneIdx: zi, surge });

        const acceptProb = lerpCurve(ACCEPTANCE_CURVE, surge);
        if (rng() < acceptProb) {
          req.status = 'accepted';
          req.offeredToPartnerId = partner.id;
          partner.status = 'busy';
          partner.busyUntilTick = state.tick + policy.serviceDurationTicks;
          events.push({ type: 'accepted', zoneIdx: zi, surge });
        } else {
          events.push({ type: 'rejected', zoneIdx: zi, surge });
        }
      }
    }
  }

  return { state: { ...state, requests, partners }, events };
}

export function completeJobs(state, policy) {
  const events = [];
  const requests = state.requests.map(r => {
    if (r.status !== 'accepted') return r;
    const partner = state.partners.find(p => p.id === r.offeredToPartnerId);
    if (partner && state.tick >= partner.busyUntilTick) {
      events.push({ type: 'fulfilled', zoneIdx: r.zoneIdx, price: r.lockedPrice, surge: r.lockedPrice / policy.basePrice });
      return { ...r, status: 'fulfilled' };
    }
    return r;
  });
  const partners = state.partners.map(p => {
    if (p.status === 'busy' && state.tick >= p.busyUntilTick) {
      return { ...p, status: 'idle', busyUntilTick: null };
    }
    return p;
  });
  return { state: { ...state, partners, requests }, events };
}

export function relocatePartners(state, policy, rng) {
  const events = [];
  const surges = state.zones.map((_, zi) => zoneSurge(state, zi, policy));
  const maxSurge = Math.max(...surges);
  const targetZone = surges.indexOf(maxSurge);
  if (maxSurge < policy.relocationThreshold) {
    return { state, events };
  }
  const partners = state.partners.map(p => {
    if (p.status !== 'idle' || p.zoneIdx === targetZone) return p;
    const fromSurge = surges[p.zoneIdx];
    if (fromSurge >= maxSurge) return p;
    if (rng() < policy.relocationStrength) {
      const avgPrice = policy.basePrice * 1.5;
      events.push({ type: 'relocated', cost: policy.relocationCostRate * avgPrice });
      return { ...p, zoneIdx: targetZone };
    }
    return p;
  });
  return { state: { ...state, partners }, events };
}

export function tick(state, policy, svcKey, activeEventKey, demandRng, decisionRng, demandOverride) {
  let events = [];
  let s = state;

  let step = spawnRequests(s, policy, svcKey, activeEventKey, demandRng, demandOverride);
  s = step.state; events = events.concat(step.events);

  step = customerAbandon(s, policy, decisionRng);
  s = step.state; events = events.concat(step.events);

  step = expireStale(s, policy);
  s = step.state; events = events.concat(step.events);

  step = matchAndOffer(s, policy, decisionRng);
  s = step.state; events = events.concat(step.events);

  step = completeJobs(s, policy);
  s = step.state; events = events.concat(step.events);

  step = relocatePartners(s, policy, decisionRng);
  s = step.state; events = events.concat(step.events);

  const requests = s.requests.filter(r =>
    r.status === 'queued' || r.status === 'accepted' || (s.tick - r.createdAtTick) < 10
  );

  const busyPartners = s.partners.filter(p => p.status === 'busy').length;

  let nextSimMin = s.simMin + 4;
  if (nextSimMin >= 24 * 60) nextSimMin = 6 * 60;

  return {
    state: { ...s, requests, tick: s.tick + 1, simMin: nextSimMin },
    events,
    snapshot: { busyPartners, totalPartners: s.partners.length }
  };
}
