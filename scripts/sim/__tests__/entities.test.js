import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequest, createPartner, resetEntityIds } from '../entities.js';

test('createRequest starts queued with attempts 0 and no locked price', () => {
  resetEntityIds();
  const r = createRequest({ zoneIdx: 3, createdAtTick: 5 });
  assert.equal(r.zoneIdx, 3);
  assert.equal(r.createdAtTick, 5);
  assert.equal(r.status, 'queued');
  assert.equal(r.attempts, 0);
  assert.equal(r.lockedPrice, null);
  assert.equal(r.offeredToPartnerId, null);
});

test('createPartner starts idle in its zone', () => {
  resetEntityIds();
  const p = createPartner({ zoneIdx: 2 });
  assert.equal(p.zoneIdx, 2);
  assert.equal(p.status, 'idle');
  assert.equal(p.busyUntilTick, null);
});

test('ids are unique and reset by resetEntityIds', () => {
  resetEntityIds();
  const r1 = createRequest({ zoneIdx: 0, createdAtTick: 0 });
  const r2 = createRequest({ zoneIdx: 0, createdAtTick: 0 });
  assert.notEqual(r1.id, r2.id);
  resetEntityIds();
  const r3 = createRequest({ zoneIdx: 0, createdAtTick: 0 });
  assert.equal(r3.id, r1.id);
});
