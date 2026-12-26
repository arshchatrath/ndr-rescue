import test from 'node:test';
import assert from 'node:assert/strict';
const { checkSlot, clock } = await import('../lib/clock.ts');
const { isStop, findDate, findSlot, readWithRules } = await import('../lib/rules.ts');
const { REPLIES, breaksPromiseRule } = await import('../lib/replies.ts');
const { decide, newState } = await import('../lib/decide.ts');
const { findAddress } = await import('../lib/privacy.ts');
const at = (iso) => (clock.now = () => new Date(iso));

test('delivery days follow the client rules, in India time', () => {
  at('2026-12-25T19:00:00Z'); // already Saturday 26 Dec, 00:30 in India
  assert.equal(findDate('tomorrow'), '2026-12-27');
  assert.deepEqual(checkSlot('2026-12-27', 'evening'), { ok: false, why: 'sunday', suggest: { date: '2026-12-28', slot: 'evening' } });
  assert.equal(checkSlot('2026-12-29', 'morning').ok, true);
  assert.deepEqual(checkSlot('2026-12-31', 'morning'), { ok: false, why: 'too_far', suggest: { date: '2026-12-29', slot: 'morning' } });
  at('2026-12-24T12:00:00Z'); // Thursday, 17:30 in India
  assert.equal(checkSlot('2026-12-24', 'evening').why, 'past');
  assert.equal(checkSlot('2026-12-27', 'evening').suggest.date, '2026-12-26'); // Sunday is the last day allowed, so go back
  at('2026-12-30T05:00:00Z');
  assert.equal(findDate('2 jan'), '2027-01-02');
});

test('STOP is an opt-out, anger is not', () => {
  for (const t of ['STOP', 'stop.', 'Please stop', 'stop messaging me', "don't message me again", 'message mat karo', 'ab message bhejna band karo', 'मुझे मैसेज मत भेजो']) assert.ok(isStop(t), t);
  for (const t of ['stop wasting my time', 'Pagal ho kya, kitni baar message karoge', "don't stop the delivery", 'stop at the gate and call', 'परेशान मत करो']) assert.ok(!isStop(t), t);
});

test('no reply the bot can send makes a promise, in any language', () => {
  for (const [key, langs] of Object.entries(REPLIES)) {
    assert.deepEqual(Object.keys(langs).sort(), ['en', 'hi', 'hinglish', 'ta'], key);
    for (const text of Object.values(langs)) {
      assert.ok(!breaksPromiseRule(text), `${key}: ${text}`);
      const vars = (t) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
      assert.equal(vars(text), vars(langs.en), `${key} uses the same details in every language`);
    }
  }
  assert.ok(breaksPromiseRule('I can give you 10% off'));
  assert.ok(breaksPromiseRule('आपको छूट मिल जाएगी'));
  assert.ok(!breaksPromiseRule('Sorry, we cannot offer a discount'));
});

test('nothing is ever written without a yes', () => {
  at('2026-12-21T04:30:00Z');
  const facts = { reason: 'CUSTOMER_NOT_REACHABLE', allowed: ['reattempt', 'address', 'prepaid', 'rto'], address: {}, pincodeOk: null };
  for (const intent of ['reschedule', 'wants_it', 'prepaid', 'return', 'not_ordered', 'address', 'promise', 'question', 'unclear', 'yes', 'no'])
    assert.equal(decide(newState(), { intent, language: 'en', date: '2026-12-22', slot: 'evening', asksPromise: false }, facts).write, undefined, intent);
});

test('dates: rejected days, counted days and ordinals', () => {
  at('2026-12-21T04:30:00Z'); // a Monday
  for (const [text, date] of [
    ["not tomorrow, come Wednesday", '2026-12-23'], ["Tomorrow doesn't suit me. Thursday, early morning", '2026-12-24'],
    ['kal nahi, parso', '2026-12-23'], ["I'm travelling tomorrow, come Wednesday", '2026-12-23'],
    ['in two days', '2026-12-23'], ['दो दिन बाद शाम को', '2026-12-23'], ['Out of station till Wednesday. Thursday evening works', '2026-12-24'], ['the 23rd please', '2026-12-23'],
    ['tomorrow, no problem', '2026-12-22'], ['3rd floor, MG Road', null], ['tomorrow or Wednesday', null],
  ]) assert.equal(findDate(text), date, text);
});

test('"any time after 5" means the evening, not any time', () => {
  for (const [text, slot] of [['any time after 5 that day', 'evening'], ['any time is fine', 'any'], ['by 5 Hill Road', null], ['before 10 please', 'morning']]) assert.equal(findSlot(text), slot, text);
});

test('an address spoken without commas still splits into street and landmark', () => {
  const a = findAddress('मकान नंबर 14 गांधीनगर हनुमान मंदिर के पास 226010');
  assert.deepEqual([a.line1, a.landmark, a.pincode], ['मकान नंबर 14 गांधीनगर', 'हनुमान मंदिर', '226010']);
  assert.equal(findAddress('budhwar ko 5 baje ke baad aana').line1, undefined);
  assert.equal(findAddress("there's a petrol pump next to it", 'landmark').landmark, 'petrol pump');
});

test('time ranges, days away and arrival times are read as the customer means them', () => {
  at('2026-12-21T04:30:00Z'); // Monday, 10:00 in India
  for (const [text, date, slot] of [
    ['tomorrow 2-4 pm', '2026-12-22', 'afternoon'], // once read as evening, from the 4 pm
    ['tomorrow between 5 and 7', '2026-12-22', 'evening'],
    ['12 to 2 tomorrow', '2026-12-22', 'afternoon'],
    ['kal 10 se 12 ke beech', '2026-12-22', 'morning'],
    ['between 10 and 11', null, 'morning'],
    ['बुधवार को दिन में दो बजे आइए', '2026-12-23', 'afternoon'],
    ["I'm in meetings all day today and tomorrow. Wednesday first thing?", '2026-12-23', 'morning'],
    ["Travelling back on Thursday, land at noon. Come once it's dark", '2026-12-24', 'evening'],
    ['my flight lands at 9 pm on Wednesday, come Thursday morning', '2026-12-24', 'morning'],
    ['कल पूरे दिन बाहर हूँ, परसों सुबह आइए', '2026-12-23', 'morning'],
    ["I'm home all day tomorrow", '2026-12-22', 'any'],
    ["I'm busy tomorrow", null, null],
    ['my flat is 10-12, Lake road', null, null],
  ]) assert.deepEqual([findDate(text), findSlot(text)], [date, slot], text);
});

test('words close to a return are not a return', () => {
  for (const t of ["please don't take it away", 'I will not accept it before Wednesday evening', 'abhi zaroorat nahi, kal shaam bhejo', 'you cannot keep it, it is mine']) assert.notEqual(readWithRules(t).intent, 'return', t);
  for (const t of ['not accepting this', 'you can keep it', 'ab zaroorat nahi hai', 'अब इसकी ज़रूरत नहीं है']) assert.equal(readWithRules(t).intent, 'return', t);
});
