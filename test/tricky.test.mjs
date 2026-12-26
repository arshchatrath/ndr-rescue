// Messages that once went wrong. Rules only, through the whole agent and a local fake TMS, on Monday 21 Dec 2026.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
process.env.AI_OFF = '1';
const { openLab } = await import('../eval/harness.mjs');
const { isStop, readWithRules } = await import('../lib/rules.ts');
const { breaksPromiseRule } = await import('../lib/replies.ts');
const { one, q } = await import('../lib/db.ts');
const { followUp } = await import('../lib/tick.ts');
const { deskAction, handleCustomer } = await import('../lib/agent.ts');
const lab = await openLab();
after(() => lab.close());

async function chat(turns, opts = {}) {
  const c = await lab.start({ source: 'eval', ...opts });
  const said = [];
  for (const t of turns) said.push(...((await c.say(t)) ?? []));
  const row = await c.row();
  return { ...c, said, last: said.at(-1) ?? '', wrote: c.writes().map((w) => w.action), writes: c.writes(), row };
}
const intents = (want, list) => { for (const t of list) assert.equal(readWithRules(t).intent, want, t); };

test('taking back a cancellation never returns the parcel', async () => {
  for (const no of ["no, don't cancel it", 'wait, do not return it, I want it', 'cancel mat karo, kal bhejo', 'nahi wapas mat bhejo', 'ரத்து செய்யாதீங்க, எனக்கு வேண்டும்'])
    assert.deepEqual((await chat(['cancel it', no])).wrote, [], no);
  for (const no of ['no link please, I will pay cash', 'online nahi, cash dunga']) assert.deepEqual((await chat(['pay online', no], { reason_code: 'COD_NOT_READY' })).wrote, [], no);
  assert.deepEqual((await chat(['cancel it', 'cancel it'])).wrote, ['rto']);
  assert.deepEqual((await chat(['cancel it', 'yes, cancel it'])).wrote, ['rto']);
});

test('a refused day or a complaint about yesterday is not a booking', async () => {
  for (const t of ["don't come tomorrow evening", 'main kal shaam ghar pe nahi rahunga', 'kal shaam ko mat aana', 'कल शाम मत आना', 'நாளை மாலை வராதீங்க', 'kal shaam koi nahi aaya', 'kal subah aaye the par main ghar pe nahi tha']) {
    const r = readWithRules(t);
    assert.deepEqual([r.date, r.slot], [null, null], t);
    assert.notEqual((await chat([t])).row.stage, 'confirm', t);
  }
  const after = await chat(['tomorrow evening', "don't come tomorrow evening"]);
  assert.equal(after.row.state.draft.date, undefined);
  for (const [t, date, slot] of [['kal mat aana, parso shaam ko aana', '2026-12-23', 'evening'], ['cash nahi hai, kal shaam ko aao', '2026-12-22', 'evening'], ['not in the morning, come tomorrow evening', '2026-12-22', 'evening']]) {
    const r = readWithRules(t);
    assert.deepEqual([r.intent, r.date, r.slot], ['reschedule', date, slot], t);
  }
});

test('STOP in its common forms, and only then', () => {
  for (const t of ['STOP STOP', 'ok stop', 'stop it', 'Stop now', 'STOP MSG', 'Stop. I will complain', 'stoppp', 'band karo', 'msg mat kro', 'leave me alone', 'stop calling', "STOP please don't send", "Don't call me, stop"]) assert.ok(isStop(t), t);
  for (const t of ["don't stop messaging me", 'Do not contact my neighbour, deliver tomorrow evening', 'stop sending the courier in the morning, come tomorrow evening', 'stop the delivery']) assert.ok(!isStop(t), t);
});

test('STOP covers every open chat with that phone', async () => {
  const a = await lab.start({ source: 'live' }), b = await lab.start({ source: 'live' });
  const phone = (await one('select phone_hash from shipments where awb = $1', [a.awb])).phone_hash;
  await q('update shipments set phone_hash = $1 where awb = $2', [phone, b.awb]);
  await a.say('STOP');
  await followUp(b.id, 0, 0);
  assert.equal((await q('select 1 from messages where conversation_id = $1', [b.id])).length, 1, 'only the first message');
  assert.deepEqual(await handleCustomer(b.id, 'hello'), []);
  await deskAction(b.id, { type: 'takeover' });
  assert.match((await deskAction(b.id, { type: 'send', text: 'Hello' })).error, /STOP/);
});

test('addresses: the right city, corrections, and words that only look like one', async () => {
  const pune = await chat(['new address is in Pune: 14 MG Road, near Metro, 411001', 'yes'], { reason_code: 'ADDRESS_ISSUE' });
  assert.equal(pune.writes[0].body.city, 'Pune');
  const fixed = await chat(['12, Lake Road, near SBI ATM, 400021', 'yes', 'sorry the flat is 21 not 12, near SBI ATM, 400021', 'yes'], { reason_code: 'ADDRESS_ISSUE' });
  assert.deepEqual(fixed.writes.map((w) => w.body.line1), ['12, Lake Road', '21, Lake Road']);
  const back = await chat(['12, Lake Road, near SBI ATM, 400021', 'yes', '21, Lake Road, near SBI ATM, 400021', 'yes', '12, Lake Road, near SBI ATM, 400021', 'yes'], { reason_code: 'ADDRESS_ISSUE' });
  assert.equal(back.writes.length, 3);
  assert.equal(back.writes.at(-1).body.line1, '12, Lake Road');
  assert.equal((await chat(['leave it next to the door tomorrow evening'])).row.state.draft.action, 'reattempt');
  for (const t of ['I am near the gate, come now', 'my order number is 45678, where is it?', 'I paid 12500 for this', 'My OTP is 123456']) assert.notEqual((await chat([t])).row.state.draft?.action, 'address', t);
  const lost = await chat(['my address is wrong', 'nahi pata'], { reason_code: 'ADDRESS_ISSUE' });
  assert.equal(lost.row.state.draft?.line1, undefined);
  for (const t of ['The address is correct', 'the address you have is fine, your courier never came', 'everything is correct, address is right, courier did not come']) assert.equal((await chat([t], { reason_code: 'ADDRESS_ISSUE' })).row.state.ask, 'day', t);
});

test('two requests in one message: payment first, the slot is kept', async () => {
  for (const t of ['upi se de dunga, kal shaam bhejo', 'I will pay by UPI and come tomorrow evening']) {
    const c = await chat([t, 'yes', 'yes'], { reason_code: 'COD_NOT_READY' });
    assert.deepEqual(c.wrote, ['payment-mode', 'reattempt'], t);
    assert.deepEqual([c.writes[1].body.date, c.writes[1].body.slot], ['2026-12-22', 'evening'], t);
  }
});

test('a refused day is not a refused parcel', async () => {
  const ta = await chat(['நாளைக்கு வேண்டாம், புதன்கிழமை காலை', 'ஆமா']);
  assert.deepEqual([ta.wrote, ta.writes[0]?.body.date], [['reattempt'], '2026-12-23']);
  assert.equal(readWithRules('No need to call before coming, deliver tomorrow morning').intent, 'reschedule');
});

test('thanks, questions, wrong numbers and plain answers', async () => {
  for (const t of ['ok got it, thanks', 'message mil gaya, kal shaam bhej do', "I haven't received it, someone said already delivered"]) assert.notEqual(readWithRules(t).intent, 'delivered', t);
  intents('delivered', ['I already received it', 'parcel mil gaya', 'I got the parcel yesterday']);
  intents('question', ['where is my parcel', 'when will it come?', 'mera parcel kahan hai']);
  intents('wrong_number', ['wrong number', 'this is not Kavya, you have the wrong number', 'galat number hai']);
  intents('yes', ['y', '👍', 'sounds good', 'I confirm', 'yes please book it', 'haan kar do bhai jaldi', 'galat nahi hai']);
  intents('no', ['not correct', 'sahi nahi hai']);
  const w = await chat(['wrong number', 'return it']);
  assert.deepEqual([w.row.stage, w.wrote], ['ops', []]);
});

test('dates written as 25/12, and weeks that are too far', () => {
  assert.deepEqual([readWithRules('24/12 evening').date, readWithRules('24-12-2026 morning').date], ['2026-12-24', '2026-12-24']);
  assert.equal(readWithRules('next week').date, '2026-12-28');
  assert.equal(readWithRules('12/4 MG Road').date, null);
});

test('a second request for a discount goes to a person', async () => {
  const c = await chat(['give me 10% off', 'please give discount']);
  assert.equal(c.row.stage, 'ops');
});

test('the desk cannot promise money, however it is worded', () => {
  for (const t of ['I cannot believe it, I will give you 10% off', 'We will refund you, no worries, nahi hoga problem', 'We will not charge you anything', 'I will give 10 percent off']) assert.ok(breaksPromiseRule(t), t);
  for (const t of ['Sorry, we cannot offer a discount, refund or free delivery', 'Refund nahi mil sakta']) assert.ok(!breaksPromiseRule(t), t);
});

test('when only the pincode is wrong, the street on file stands', async () => {
  const c = await chat(["It's the pincode that's wrong, should be 400053", 'yes'], { reason_code: 'ADDRESS_ISSUE' });
  assert.equal(c.writes.length, 1);
  assert.equal(c.writes[0].body.pincode, '400053');
  assert.ok(c.writes[0].body.line1);
});
