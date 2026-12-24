import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

// One fake server plays Groq and Gnani. Models in "out" have used up their free limit.
const asked = [], out = new Set();
const server = createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d)).on('end', () => {
    const { model } = JSON.parse(raw);
    asked.push(model);
    if (out.has(model)) { res.writeHead(429, { 'retry-after': '600' }).end('{}'); return; }
    res.end(JSON.stringify({ choices: [{ message: { content: '{"intent":"off_topic","language":"en","date":null,"slot":null,"asks_promise":false}' } }] }));
  });
}).listen(0);
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}`;
delete process.env.LOCAL_LLM_URL; delete process.env.GROQ_MODELS;
Object.assign(process.env, { AI_OFF: '0', GROQ_URL: url, GROQ_API_KEY: 'test', GNANI_URL: url, GNANI_API_KEY: 'test' });
const { readWithAi } = await import('../lib/ai.ts');
test.after(() => server.close());
const read = async () => { asked.length = 0; return readWithAi('hello there', { conversationId: null, reason: 'X', lastQuestion: '', sure: false }); };

test('Groq is asked first, then Gnani, then the rules, and a used-up model is left alone', async () => {
  const [big, small, gnani] = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'evon-v3.5'];
  assert.equal((await read()).intent, 'off_topic');
  assert.deepEqual(asked, [big]);
  out.add(big).add(small);
  assert.equal((await read()).intent, 'off_topic');
  assert.deepEqual(asked, [big, small, gnani]);
  await read();
  assert.deepEqual(asked, [gnani], 'no waiting on models that said they are out');
  out.add(gnani);
  assert.equal(await read(), null);
});
