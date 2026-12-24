import test from 'node:test';
import assert from 'node:assert/strict';
process.env.TMS_RATE_LIMIT = '10';
const { startFakeTms } = await import('./fake-tms.mjs');
const { Tms, TmsUnavailable, tenantFor } = await import('../lib/tms.ts');

test('parallel calls never pass the per-minute limit, and background work leaves room', async () => {
  const fake = await startFakeTms({ limit: Infinity });
  process.env.TMS_URL = fake.url;
  const id = await tenantFor('limit-key', 'sim');
  const run = (n, opts) => Promise.allSettled(Array.from({ length: n }, () => new Tms(id, { deadlineMs: 900, ...opts }).pincode('400021')));
  const background = await run(9, { background: true });
  assert.equal(background.filter((r) => r.status === 'fulfilled').length, 5);
  const customer = await run(12, {});
  assert.equal(customer.filter((r) => r.status === 'fulfilled').length, 5);
  assert.ok(customer.find((r) => r.status === 'rejected').reason instanceof TmsUnavailable);
  assert.equal(fake.stats.calls, 10);
  fake.close();
});

test('Retry-After is obeyed', async () => {
  const fake = await startFakeTms({ limit: 0 });
  process.env.TMS_URL = fake.url;
  const id = await tenantFor('retry-key', 'sim');
  await assert.rejects(new Tms(id, { deadlineMs: 900 }).pincode('400021'), TmsUnavailable);
  assert.equal(fake.stats.calls, 1);
  fake.close();
});
