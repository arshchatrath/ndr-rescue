// Spoken test: our own chats are spoken by several voices, written down by speech to text,
// and played through the real agent. Needs GNANI_API_KEY. Usage: npm run eval:voice [-- --limit N]
import { readFile, writeFile } from 'node:fs/promises';
process.env.AI_OFF = '1';
const limit = Number(process.argv[process.argv.indexOf('--limit') + 1]) || 40;
const { hear, say } = await import('../lib/voice.ts');
const { openLab, runCase } = await import('./harness.mjs');
const { q } = await import('../lib/db.ts');
const VOICES = ['Arko', 'Avinash', 'Prakash', 'Riyaa', 'Shubham', 'Sunaina', 'Tarika']; // never the bot's own voice
const all = [...JSON.parse(await readFile('eval/unseen.json', 'utf8')), ...JSON.parse(await readFile('eval/heldout.json', 'utf8'))].filter((c) => c.customer_turns.length);
const cases = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / limit)) === 0).slice(0, limit);

const memory = new Map();
async function heard(text, language, voice) {
  const key = voice + text;
  if (!memory.has(key)) {
    const audio = await say(text, language, null, voice);
    memory.set(key, audio ? await hear(new Blob([audio], { type: 'audio/mpeg' }), text.length / 12) : null);
  }
  return memory.get(key);
}
const lab = await openLab();
const tally = {}, out = [];
let n = 0;
for (const c of cases) {
  const turns = [];
  for (const t of c.customer_turns) turns.push(await heard(t, c.language, VOICES[n % VOICES.length]));
  n++;
  if (turns.includes(null)) { console.log('SKIPPED, speech service failed:', c.conversation_id); continue; }
  const why = await runCase(lab, { ...c, said: c.customer_turns, customer_turns: turns });
  for (const k of ['all', c.language]) { tally[k] ??= { correct: 0, total: 0 }; tally[k].total++; if (!why) tally[k].correct++; }
  out.push({ ...c, said: c.customer_turns, customer_turns: turns });
  if (why) console.log(`FAIL ${c.conversation_id} [${c.language}] said ${c.customer_turns.join(' | ')}\n     heard ${turns.join(' | ')}\n     ${why.slice(0, 200)}`);
}
console.table(tally);
console.table(await q(`select model, count(*)::int as calls, count(*) filter (where not ok)::int as failed, round(avg(ms))::int as avg_ms, round((sum(cost_usd) * 90)::numeric, 2)::float8 as rupees from ai_calls group by 1`));
await writeFile('eval/spoken.json', `[\n${out.map((c) => '  ' + JSON.stringify(c)).join(',\n')}\n]\n`);
lab.close();
process.exit(0);
