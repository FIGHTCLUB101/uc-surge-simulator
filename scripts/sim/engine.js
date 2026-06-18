// scripts/sim/engine.js
import { createPartner } from './entities.js';
import { computeDemandIndex } from './zones-data.js';
import { surgeMultiplier } from './policy.js';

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
    const count = Math.round(demand * policy.spawnRate);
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
