import test from 'node:test';
import assert from 'node:assert/strict';
import { createMetricsTracker, recordTick, computeMetrics } from '../metrics.js';
import { createPolicy } from '../policy.js';

function tickOf(events, busyPartners = 0, totalPartners = 10) {
  return { events, snapshot: { busyPartners, totalPartners } };
}

test('liquidity is fulfilled over fulfilled+expired', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 600, surge: 1.0 },
    { type: 'fulfilled', zoneIdx: 0, price: 600, surge: 1.0 },
    { type: 'expired', zoneIdx: 0, price: 600, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.liquidity, 2 / 3);
});

test('liquidity defaults to 1 when no fulfilled or expired events exist yet', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.liquidity, 1);
});

test('conversion is null when no surge-zone events exist (e.g. flat pricing lane)', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 599, surge: 1.0 },
    { type: 'expired',   zoneIdx: 0, price: 599, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.conversion, null);
});

test('conversion only counts requests created/expired while surge was above 1.5', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'expired', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'fulfilled', zoneIdx: 0, price: 599, surge: 1.0 } // not a surge-zone event, excluded
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.conversion, 0.5);
});

test('partnerAcceptance is restricted to surge-zone offers', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'offered', zoneIdx: 0, surge: 1.8 },
    { type: 'accepted', zoneIdx: 0, surge: 1.8 },
    { type: 'offered', zoneIdx: 0, surge: 1.0 },
    { type: 'rejected', zoneIdx: 0, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.partnerAcceptance, 1); // 1 of 1 surge-zone offer accepted
});

test('offerToBookingRatio is total offers over accepted', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'offered', zoneIdx: 0, surge: 1 },
    { type: 'offered', zoneIdx: 0, surge: 1 },
    { type: 'accepted', zoneIdx: 0, surge: 1 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.offerToBookingRatio, 2);
});

test('gmv sums fulfilled prices and partnerEarnings applies payoutRate minus relocation cost', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 1000, surge: 1.5 },
    { type: 'relocated', cost: 50 }
  ]));
  const policy = createPolicy({ payoutRate: 0.7 });
  const m = computeMetrics(t, policy);
  assert.equal(m.gmv, 1000);
  assert.equal(m.partnerEarnings, 1000 * 0.7 - 50);
});

test('driverUtilization is busy-ticks over total active-partner-ticks across the window', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([], 4, 10));
  recordTick(t, tickOf([], 6, 10));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.driverUtilization, (4 + 6) / (10 + 10));
});

test('revenueLoss sums the would-be price of expired requests', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'expired', zoneIdx: 0, price: 750, surge: 1.5 },
    { type: 'expired', zoneIdx: 0, price: 599, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.revenueLoss, 1349);
});

test('distribution buckets accepted requests by the surge multiplier they were priced at', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'accepted', zoneIdx: 0, surge: 1.0 },
    { type: 'accepted', zoneIdx: 0, surge: 1.2 },
    { type: 'accepted', zoneIdx: 0, surge: 2.5 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.distribution['1.0x'], 1);
  assert.equal(m.distribution['1.2x'], 1);
  assert.equal(m.distribution['2.2x+'], 1);
});

test('recordTick keeps only the most recent 30 ticks', () => {
  const t = createMetricsTracker();
  for (let i = 0; i < 35; i++) {
    recordTick(t, tickOf([{ type: 'fulfilled', zoneIdx: 0, price: 1, surge: 1 }]));
  }
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.gmv, 30);
});

test('liquidity counts abandoned requests as unfulfilled (denominator includes abandoned)', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 750, surge: 1.0 },
    { type: 'abandoned', zoneIdx: 0, price: 750, surge: 2.0 },
    { type: 'expired',   zoneIdx: 0, price: 750, surge: 1.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.liquidity, 1 / 3);
});

test('conversion denominator includes surge-zone abandoned requests', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'fulfilled', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'abandoned', zoneIdx: 0, price: 900, surge: 1.8 },
    { type: 'expired',   zoneIdx: 0, price: 900, surge: 1.8 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.conversion, 1 / 3);
});

test('revenueLoss includes abandoned request prices', () => {
  const t = createMetricsTracker();
  recordTick(t, tickOf([
    { type: 'expired',   zoneIdx: 0, price: 750, surge: 1.0 },
    { type: 'abandoned', zoneIdx: 0, price: 900, surge: 2.0 }
  ]));
  const m = computeMetrics(t, createPolicy());
  assert.equal(m.revenueLoss, 1650);
});
