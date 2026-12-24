import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

// A stand-in for Gnani. "hears" is what the customer says next; "spoken" is what we asked it to say.
const spoken = [], hears = [], labels = [], asked = [];
let failures = 0;
const gnani = createServer((req, res) => {
  let body = '';
  req.setEncoding('latin1').on('data', (d) => (body += d)).on('end', () => {
    const json = () => JSON.parse(Buffer.from(body, 'latin1').toString('utf8'));
    if (failures > 0) { failures--; res.writeHead(500).end('{}'); return; }
    if (req.url.includes('/tts/')) { spoken.push(json()); res.writeHead(200, { 'content-type': 'audio/mpeg' }).end('mp3'); return; }
    if (req.url.includes('/stt/')) { res.end(JSON.stringify({ transcript: hears.shift() ?? '' })); return; }
    asked.push(json());
    res.end(JSON.stringify({ choices: [{ message: { content: labels[0]?.cutOff ? labels.shift().cutOff : JSON.stringify(labels.shift()) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  });
}).listen(0);
await new Promise((r) => gnani.once('listening', r));
process.env.GNANI_URL = `http://127.0.0.1:${gnani.address().port}`;
process.env.GNANI_API_KEY = 'test';
process.env.AI_OFF = '1';
delete process.env.GROQ_API_KEY; delete process.env.LOCAL_LLM_URL;

const { openLab } = await import('../eval/harness.mjs');
const { one, q } = await import('../lib/db.ts');
const { answer, hangUp, ring, takeTurn } = await import('../lib/call.ts');
const { followUp } = await import('../lib/tick.ts');
const { isStop } = await import('../lib/rules.ts');
const { forSpeech } = await import('../lib/voice.ts');
const lab = await openLab();
test.after(() => { lab.close(); gnani.close(); });
const speak = (id, text) => { hears.splice(0, 9, text); return takeTurn(id, new Blob(['x'], { type: 'audio/wav' }), 2); };
const row = (id) => one('select * from conversations where id = $1', [id]);

test('silence: one reminder, one call, then a person', async () => {
  const c = await lab.start();
  assert.equal((await followUp(c.id, 0, 0)).reminded, 1);
  assert.equal((await row(c.id)).call, 'ringing');
  assert.equal((await followUp(c.id, 0, 0)).handed, 0, 'nobody takes over while it rings');
  await q(`update conversations set call_at = now() - interval '2 minutes' where id = $1`, [c.id]);
  assert.equal((await followUp(c.id, 0, 0)).handed, 1);
  const end = await row(c.id);
  assert.deepEqual([end.call, end.stage, end.human_reason], ['missed', 'ops', 'No reply to the reminder or the call']);
  await followUp(c.id, 0, 0);
  assert.equal((await q(`select 1 as x from messages where conversation_id = $1`, [c.id])).length, 2, 'the first message and one reminder');
});

test('a booking made by voice is read back, saved once, and the call ends', async () => {
  const c = await lab.start({ language: 'hi' });
  await ring(c.id, 'test');
  const hello = await answer(c.id);
  assert.match(hello.text, /ऑटोमेटेड कॉल/, 'says that it is an automated call');
  failures = 2; // the speech service is flaky, so we retry
  const back = await speak(c.id, 'कल शाम को आ जाओ।');
  assert.match(back.text, /सही है/);
  assert.equal(c.writes().length, 0, 'nothing is saved before a yes');
  const done = await speak(c.id, 'हाँ जी।');
  assert.ok(done.over && done.audio);
  assert.equal(c.writes().length, 1);
  assert.equal((await row(c.id)).call, 'ended');
  assert.equal(await speak(c.id, 'कल सुबह'), null, 'a finished call takes no more turns');
});

test('STOP works by voice, also in mixed scripts', async () => {
  for (const t of ['Stop मुझे message मत भेजो।', 'message भेजना बंद करो', "Lose my number. I don't want to hear from you", 'स्टॉप', 'எனக்கு message அனுப்பாதீங்க']) assert.ok(isStop(t), t);
  for (const t of ['message मिला, कल आना', 'मुझे message भेजो', 'பார்சல் அனுப்புங்கள்']) assert.ok(!isStop(t), t);
  const c = await lab.start();
  await ring(c.id, 'test'); await answer(c.id);
  assert.ok((await speak(c.id, 'Stop मुझे message मत भेजो।')).over);
  assert.equal((await row(c.id)).stage, 'stopped');
  assert.equal(await ring(c.id, 'again'), false, 'never call someone who said STOP');
});

test('silence on the line is asked again and never counts against the customer', async () => {
  const c = await lab.start();
  await ring(c.id, 'test'); await answer(c.id);
  for (let i = 0; i < 3; i++) assert.match((await speak(c.id, '')).text, /could not hear/);
  assert.equal((await row(c.id)).stage, 'open');
  await hangUp(c.id);
});

test('money and pincodes are spoken the way people say them', () => {
  assert.equal(forSpeech('Rs 499 to 400021', 'en'), '499 rupees to 4 0 0 0 2 1');
  assert.equal(forSpeech('₹1499', 'hi'), '1499 रुपये');
});

test('the stand-in AI sees masked text and cannot invent a delivery day', async () => {
  process.env.AI_OFF = '0';
  try {
    const c = await lab.start();
    labels.push({ intent: 'reschedule', language: 'en', date: '2026-12-21', slot: 'morning', asks_promise: false });
    const [reply] = await c.say('call 9876543210, tomorrow or Wednesday, before noon');
    assert.match(reply, /Which day/); // it named a day the customer never said, so we ask
    assert.ok(asked.length && !JSON.stringify(asked).includes('9876543210'));
    labels.push({ cutOff: '{ "intent": "off_topic", "language": "hi"\n\n\n' });
    const [off] = await c.say('bhai share market me kya chal raha hai'); // the answer is cut off after the intent
    assert.match(off, /parcel/i);
    assert.doesNotMatch(off, /[\u0900-\u097F]|24 Dec/, 'a Roman-script message is not answered in Hindi script');
    const n = asked.length;
    await c.say('tomorrow evening');
    assert.equal(asked.length, n, 'clear messages do not use the daily quota');
    process.env.LOCAL_LLM_URL = `${process.env.GNANI_URL}/v1/`;
    labels.push({ intent: 'off_topic', language: 'en', date: null, slot: null, asks_promise: false });
    await (await lab.start()).say('what do you make of the stock exchange');
    assert.equal(asked.at(-1).model, 'qwen3:4b', 'a local model can take the same place');
    delete process.env.LOCAL_LLM_URL;
  } finally { process.env.AI_OFF = '1'; }
});
