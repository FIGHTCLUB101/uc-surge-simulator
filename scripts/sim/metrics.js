const WINDOW = 30;

export function createMetricsTracker() {
  return { buffer: [] };
}

export function recordTick(tracker, { events, snapshot }) {
  tracker.buffer.push({ events, snapshot });
  if (tracker.buffer.length > WINDOW) tracker.buffer.shift();
}

function flatEvents(tracker) {
  return tracker.buffer.flatMap(b => b.events);
}

export function computeMetrics(tracker, policy) {
  const events = flatEvents(tracker);
  const fulfilled = events.filter(e => e.type === 'fulfilled');
  const expired = events.filter(e => e.type === 'expired');
  const offered = events.filter(e => e.type === 'offered');
  const accepted = events.filter(e => e.type === 'accepted');
  const relocated = events.filter(e => e.type === 'relocated');
  const abandoned = events.filter(e => e.type === 'abandoned');

  const liquidity = (fulfilled.length + expired.length + abandoned.length) === 0
    ? 1
    : fulfilled.length / (fulfilled.length + expired.length + abandoned.length);

  const surgeFulfilled = fulfilled.filter(e => e.surge > 1.5).length;
  const surgeExpired = expired.filter(e => e.surge > 1.5).length;
  const surgeAbandoned = abandoned.filter(e => e.surge > 1.5).length;
  const conversion = (surgeFulfilled + surgeExpired + surgeAbandoned) === 0
    ? null
    : surgeFulfilled / (surgeFulfilled + surgeExpired + surgeAbandoned);

  const surgeOffered = offered.filter(e => e.surge > 1.5).length;
  const surgeAccepted = accepted.filter(e => e.surge > 1.5).length;
  const partnerAcceptance = surgeOffered === 0
    ? (offered.length === 0 ? 1 : accepted.length / offered.length)
    : surgeAccepted / surgeOffered;

  const offerToBookingRatio = accepted.length === 0 ? offered.length : offered.length / accepted.length;

  const gmv = fulfilled.reduce((sum, e) => sum + e.price, 0);
  const relocationCost = relocated.reduce((sum, e) => sum + e.cost, 0);
  const partnerEarnings = gmv * policy.payoutRate - relocationCost;

  const totalActive = tracker.buffer.reduce((a, b) => a + b.snapshot.totalPartners, 0);
  const totalBusy = tracker.buffer.reduce((a, b) => a + b.snapshot.busyPartners, 0);
  const driverUtilization = totalActive === 0 ? 0 : totalBusy / totalActive;

  const revenueLoss = expired.reduce((sum, e) => sum + e.price, 0)
                  + abandoned.reduce((sum, e) => sum + e.price, 0);

  const distribution = { '1.0x': 0, '1.2x': 0, '1.5x': 0, '1.8x': 0, '2.2x+': 0 };
  for (const e of accepted) {
    if (e.surge <= 1.0) distribution['1.0x']++;
    else if (e.surge <= 1.2) distribution['1.2x']++;
    else if (e.surge <= 1.5) distribution['1.5x']++;
    else if (e.surge <= 1.8) distribution['1.8x']++;
    else distribution['2.2x+']++;
  }

  return {
    liquidity, conversion, partnerAcceptance, offerToBookingRatio,
    gmv, partnerEarnings, driverUtilization, revenueLoss, distribution
  };
}
