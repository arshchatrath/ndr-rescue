import test from 'node:test';
import assert from 'node:assert/strict';
process.env.AI_OFF = '1';
const { openLab } = await import('../eval/harness.mjs');
const { q, one } = await import('../lib/db.ts');
const { finishPending, writeOnce } = await import('../lib/writes.ts');
const { announceSettled } = await import('../lib/agent.ts');
const { Tms } = await import('../lib/tms.ts');

const lab = await openLab();
test.after(() => lab.close());

test('a write that succeeds but loses its response is booked once', async () => {
  const c = await lab.start();
  await c.say('tomorrow evening');
  lab.tms.faults.push('lost', 'drop', 'error');
  const [reply] = await c.say('yes');
  assert.match(reply, /Booked/);
  assert.equal(c.writes().length, 1);
  assert.deepEqual(lab.tms.ships.get(c.awb).next_attempt, { date: '2026-12-22', slot: 'evening' });
  const kinds = (await q('select kind from events where awb = $1 order by id', [c.awb])).map((e) => e.kind);
  assert.equal(kinds.filter((k) => k === 'tms_retry').length, 3);
  assert.deepEqual(kinds.slice(-2), ['tms_write', 'bot_message']);
});

test('two "yes" messages at the same moment still book once', async () => {
  const c = await lab.start();
  await c.say('tomorrow evening');
  await Promise.all([c.say('yes'), c.say('yes')]);
  assert.equal(c.writes().length, 1);
});

test('two chats about one parcel cannot book it twice, or book and return it', async () => {
  const c = await lab.start();
  const s = await one('select * from shipments where awb = $1', [c.awb]);
  const results = await Promise.all([
    writeOnce(s, 'reattempt', { date: '2026-12-22', slot: 'evening' }, c.id),
    writeOnce(s, 'reattempt', { date: '2026-12-23', slot: 'morning' }, c.id),
    writeOnce(s, 'rto', { reason: 'x' }, c.id),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(c.writes().length, 1);
});

test('when the TMS stays down, the customer is told the truth and the write finishes later, once', async () => {
  const c = await lab.start();
  const s = await one('select * from shipments where awb = $1', [c.awb]);
  await c.say('tomorrow evening');
  lab.tms.faults.push('lost', ...Array(20).fill('error'));
  const r = await writeOnce(s, 'reattempt', { date: '2026-12-22', slot: 'evening' }, c.id, 1_500);
  assert.deepEqual(r, { ok: false, why: 'pending' });
  lab.tms.faults.length = 0;
  await q(`update tms_writes set created_at = now() - interval '5 minutes' where awb = $1`, [c.awb]);
  const done = await finishPending(s.tenant_id, 5_000);
  assert.equal(done.length, 1);
  await announceSettled(c.id, 'reattempt');
  assert.equal(c.writes().length, 1);
  assert.equal((await c.row()).outcome, 'reattempt');
});

test('a TMS write without an idempotency key is refused in code', async () => {
  await assert.rejects(new Tms(lab.tenant).call('POST', '/v1/shipments/x/rto', {}), /idempotency key/);
});

test('the drill on /try loses a real answer, books once and proves it from the TMS timeline', async () => {
  const c = await lab.start();
  await q('update conversations set drill = true where id = $1', [c.id]);
  await c.say('tomorrow evening');
  await c.say('yes');
  assert.equal(c.writes().length, 1);
  const proof = await one(`select detail from events where awb = $1 and kind = 'proof'`, [c.awb]);
  assert.equal(proof.detail, 'Sent 2 times with one key. The TMS timeline shows it 1 time');
});

test('a live parcel can never be put through the drill', async () => {
  const c = await lab.start({ source: 'live' });
  await q('update conversations set drill = true where id = $1', [c.id]);
  await c.say('tomorrow evening');
  await c.say('yes');
  assert.equal((await q(`select 1 from events where awb = $1 and kind in ('tms_retry', 'proof')`, [c.awb])).length, 0);
  assert.equal(c.writes().length, 1);
});
