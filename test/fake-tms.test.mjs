import test from 'node:test';
import assert from 'node:assert/strict';
import { startFakeTms } from './fake-tms.mjs';

test('a lost response still writes, and the same key never writes twice', async () => {
  const tms = await startFakeTms({ now: () => new Date('2026-12-21T06:00:00Z') });
  tms.add({ awb: 'A1', ndr_id: 'N1', reason_code: 'CUSTOMER_NOT_REACHABLE', attempted_at: '2026-12-21T05:00:00Z', address: { line1: 'x', city: 'Mumbai', pincode: '400013' } });
  const book = (key, date = '2026-12-22') => fetch(`${tms.url}/v1/shipments/A1/reattempt`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ date, slot: 'evening' }) }).then((r) => r.status, () => 0);
  tms.faults.push('lost', 'drop');
  assert.equal(await book('k'), 500);
  assert.equal(await book('k'), 0);
  assert.equal(await book('k'), 200);
  assert.equal(tms.stats.writes.length, 1);
  assert.equal(await book('other'), 200); // a new key does double-book, as on the real TMS
  assert.equal(tms.stats.writes.length, 2);
  assert.equal(await book('late', '2026-12-25'), 422);
  tms.close();
});
