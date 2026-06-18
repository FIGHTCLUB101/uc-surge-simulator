// scripts/sim/entities.js
let requestSeq = 0;
let partnerSeq = 0;

export function createRequest({ zoneIdx, createdAtTick }) {
  return {
    id: `r${requestSeq++}`,
    zoneIdx,
    createdAtTick,
    status: 'queued', // 'queued' | 'accepted' | 'fulfilled' | 'expired'
    offeredToPartnerId: null,
    lockedPrice: null,
    attempts: 0
  };
}

export function createPartner({ zoneIdx }) {
  return {
    id: `p${partnerSeq++}`,
    zoneIdx,
    status: 'idle', // 'idle' | 'busy'
    busyUntilTick: null
  };
}

export function resetEntityIds() {
  requestSeq = 0;
  partnerSeq = 0;
}
