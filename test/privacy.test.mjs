import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// A stand-in for the AI provider that records everything we send it, then fails.
const sent = [];
const ai = http.createServer(async (req, res) => {
  let raw = '';
  for await (const c of req) raw += c;
  sent.push(raw);
  res.writeHead(400, { 'content-type': 'application/json' }).end('{"type":"error","error":{"type":"invalid_request_error","message":"no"}}');
});
await new Promise((r) => ai.listen(0, '127.0.0.1', r));
delete process.env.GNANI_API_KEY; delete process.env.LOCAL_LLM_URL;
process.env.GROQ_API_KEY = 'test-key';
process.env.GROQ_URL = `http://127.0.0.1:${ai.address().port}`;
const errors = [];
console.error = (...a) => errors.push(a.join(' '));

const { openLab } = await import('../eval/harness.mjs');
const { mask, findAddress } = await import('../lib/privacy.ts');
const { q } = await import('../lib/db.ts');
const lab = await openLab();
test.after(() => { lab.close(); ai.close(); });

test('no address, phone or name reaches the AI or the logs, and chats still work when the AI fails', async () => {
  const chats = [
    ['CUSTOMER_NOT_REACHABLE', 'My number is 98765 43210, this is Kavya, can you ring me about it'],
    ['CUSTOMER_NOT_REACHABLE', 'I moved from 14, Sample Colony, what now'],
    ['ADDRESS_ISSUE', 'Flat 11, Rose Garden Apartments, Sector 9, near Lotus Bakery, pincode 560038'],
    ['ADDRESS_ISSUE', 'मकान नंबर 14, गांधी नगर, हनुमान मंदिर के पास, 226010'],
    ['ADDRESS_ISSUE', 'எண் 12, காந்தி தெரு, பிள்ளையார் கோவில் அருகில், 641012'],
    ['CUSTOMER_REFUSED', 'maybe leave it at Rose Garden Apartments Sector 9 or whatever'],
    ['CUSTOMER_NOT_REACHABLE', 'फोन ९८७६५४३२१० पर बात करनी थी मुझे'],
    ['CUSTOMER_NOT_REACHABLE', 'tomorrow evening works for me I think'],
  ];
  for (const [reason_code, text] of chats) assert.equal((await (await lab.start({ reason_code })).say(text)).length, 1);
  assert.ok(sent.length >= 3, 'the AI was called');
  const all = [...sent, ...errors, ...(await q('select detail from events')).map((e) => e.detail)].join('\n');
  for (const secret of ['98765', '9876543210', 'Kavya', 'Civil Lines', 'Rose Garden', 'Lotus', 'गांधी', 'हनुमान', 'காந்தி', 'பிள்ளையார்'])
    assert.ok(!all.includes(secret), `leaked ${secret}`);
});

test('building names, landlines and other people are hidden, and our own read-back never goes out', async () => {
  for (const [text, secrets] of [
    ['I stay at B 12 Lotus Pride, Andheri East', ['Lotus Pride', 'Andheri']], ['B-1204 Oberoi Splendor', ['1204', 'Oberoi']], ['My name is Ramesh Gupta', ['Ramesh', 'Gupta']],
    ['call me on 022 2345 6789', ['2345', '6789']], ['give it to Suresh, he is home', ['Suresh']], ['मेरा नाम रमेश है', ['रमेश']],
  ]) for (const secret of secrets) assert.ok(!mask(text).includes(secret), `${secret} in ${mask(text)}`);
  for (const text of ['give me 10 percent off', 'come at 5 tomorrow', '25-12-2026 morning', 'this is wrong', 'I am not home', 'call me tomorrow', 'deliver on 24 December, evening']) assert.equal(mask(text), text);
  sent.length = 0;
  const c = await lab.start({ reason_code: 'ADDRESS_ISSUE' });
  await c.say('Flat 11, Orchid Towers, Sector 9, near Tulip Bakery, 560038');
  await c.say('hmm let me think about whether that is right');
  assert.ok(sent.length, 'the AI was called');
  for (const secret of ['Orchid', 'Tulip', '560038']) assert.ok(!sent.join().includes(secret), secret);
});

test('mask keeps the meaning', () => {
  assert.equal(mask('tomorrow evening is fine'), 'tomorrow evening is fine');
  assert.equal(mask('call 9876543210'), 'call [PHONE]');
  assert.equal(mask('pincode is 400021'), 'pincode is [PINCODE]');
});

test('times, amounts and phone numbers are not mistaken for addresses', () => {
  for (const t of ['tomorrow at 5 pm', 'kal 5 baje aana', '24 dec evening', 'is it 1499 rupees?', 'call me on 9876543210']) assert.deepEqual(findAddress(t), {}, t);
});
