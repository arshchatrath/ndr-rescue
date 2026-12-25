// The background work: finding new failures, contacting people once per failure, and finishing late writes.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
process.env.AI_OFF = '1';
const { openLab } = await import('../eval/harness.mjs');
const { q, one } = await import('../lib/db.ts');
const { tick } = await import('../lib/tick.ts');
const lab = await openLab(new Date().toISOString());
process.env.TMS_API_KEY = `lab-key-${lab.tms.url}`;
after(() => lab.close());

const fail = (n, more = {}) => lab.tms.add({ awb: `T${n}`, ndr_id: `N${n}`, brand: 'Plum', reason_code: 'CUSTOMER_NOT_REACHABLE', courier_remark: '', attempt_no: 1, attempted_at: new Date(Date.now() - 48 * 36e5).toISOString(), payment_mode: 'COD', cod_amount: 1,
  customer: { name: 'Kavya Sharma', phone: `97${String(1e7 + n)}`, preferred_language: 'en' }, address: { line1: '1, A Road', city: 'Mumbai', pincode: '400013' }, items: [], ...more });
const saved = async () => (await one('select count(*)::int as n from shipments')).n;
const chats = (awb) => q('select * from conversations where awb = $1 order by started_at', [awb]);

test('a burst of new failures over several pages is not missed', async () => {
  for (let n = 0; n < 60; n++) fail(n);
  await tick();
  assert.equal(await saved(), 60);
  for (let n = 60; n < 230; n++) fail(n);
  await tick();
  assert.equal(await saved(), 230);
  const before = lab.tms.stats.calls;
  await tick();
  assert.ok(lab.tms.stats.calls - before <= 2, 'a quiet round reads only the two ends');
});

test('a parcel that fails again gets a new chat, and one failure gets only one', async () => {
  fail(900, { attempted_at: new Date(Date.now() - 36e5).toISOString() });
  await tick(); await tick();
  assert.equal((await chats('T900')).length, 1);
  fail(900, { ndr_id: 'N900-2', attempt_no: 2, attempted_at: new Date().toISOString() });
  await tick(); await tick();
  const all = await chats('T900');
  assert.deepEqual(all.map((c) => c.ndr_id), ['N900', 'N900-2']);
  assert.equal((await one(`select attempt_no from shipments where awb = 'T900'`)).attempt_no, 2);
});

test('a parcel already settled in the TMS gets no message', async () => {
  fail(901, { attempted_at: new Date().toISOString() });
  lab.tms.ships.get('T901').status = 'RTO_CONFIRMED';
  await tick();
  assert.equal((await chats('T901')).length, 0);
});

test('when a late write is refused, the customer is told and a person takes over', async () => {
  const { announceSettled } = await import('../lib/agent.ts');
  const [c] = await chats('T900');
  await announceSettled(c.id, 'reattempt', 'INVALID_DATE');
  const now = await one('select * from conversations where id = $1', [c.id]);
  assert.deepEqual([now.stage, now.human_reason], ['ops', 'TMS refused: INVALID_DATE']);
  assert.match((await one('select text from messages where conversation_id = $1 order by id desc limit 1', [c.id])).text, /person on our team/);
});
