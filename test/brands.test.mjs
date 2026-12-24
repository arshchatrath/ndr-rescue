import test from 'node:test';
import assert from 'node:assert/strict';
process.env.AI_OFF = '1';
const { openLab } = await import('../eval/harness.mjs');
const { q } = await import('../lib/db.ts');
const { REPLIES, FORMAL, breaksPromiseRule } = await import('../lib/replies.ts');
const lab = await openLab();
test.after(() => lab.close());
const brand = (name, tone, actions, languages) => q('insert into brand_config (brand, tone, actions, languages) values ($1, $2, $3, $4)', [name, tone, actions, languages]);
const ALL = ['reattempt', 'address', 'prepaid', 'rto'], LANGS = ['en', 'hi', 'hinglish', 'ta'];

test('formal tone lasts for the whole chat, not only the greeting', async () => {
  await brand('Formal Co', 'formal', ALL, LANGS);
  const c = await lab.start({ brand: 'Formal Co' });
  const [confirm] = await c.say('tomorrow evening'), [done] = await c.say('yes');
  assert.match(confirm, /would be scheduled.*Kindly confirm/);
  assert.match(done, /Your delivery is confirmed/);
  const f = await lab.start({ brand: 'Plum' });
  assert.match((await f.say('tomorrow evening'))[0], /^So we deliver on/);
});

test('formal sentences exist in every language, carry the same details and promise nothing', () => {
  const vars = (t) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const [key, langs] of Object.entries(FORMAL)) for (const l of LANGS) {
    assert.ok(langs[l], `${key} ${l}`);
    assert.equal(vars(langs[l]), vars(REPLIES[key][l]), `${key} ${l}`);
    assert.ok(!breaksPromiseRule(langs[l]), `${key} ${l}`);
  }
});

test('an action the brand switched off goes to a person and is never written', async () => {
  await brand('Strict Co', 'friendly', ['reattempt'], LANGS);
  for (const [reason_code, text] of [['CUSTOMER_REFUSED', 'cancel it, send it back'], ['COD_NOT_READY', 'send me the UPI link']]) {
    const c = await lab.start({ brand: 'Strict Co', reason_code });
    assert.match((await c.say(text))[0], /person on our team/);
    await c.say('yes');
    assert.equal(c.writes().length, 0, text);
  }
});

test('the bot does not switch to a language the brand switched off', async () => {
  await brand('English Co', 'friendly', ALL, ['en']);
  const c = await lab.start({ brand: 'English Co' });
  assert.match((await c.say('நாளை மாலை வாருங்கள்'))[0], /^So we deliver on/);
});
