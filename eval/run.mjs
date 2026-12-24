// npm run eval -- <file.jsonl | file.json> [--ai] [--limit N] [--shard 1/4] [--pace MS] [--every K] [--min PERCENT] [--out FILE]
import { readFile, writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const file = args.find((a, i) => /\.jsonl?$/.test(a) && args[i - 1] !== '--out') ?? 'eval/unseen.json';
if (!args.includes('--ai')) process.env.AI_OFF = '1';

const { openLab, runCase } = await import('./harness.mjs');
const { q } = await import('../lib/db.ts');
const raw = await readFile(file, 'utf8');
let cases = file.endsWith('.jsonl') ? raw.trim().split('\n').map((l) => JSON.parse(l)) : JSON.parse(raw);
const every = Number(flag('--every') ?? 1);
cases = cases.filter((_, i) => i % every === 0).slice(0, Number(flag('--limit') ?? Infinity));

const [part, parts] = (flag('--shard') ?? '1/1').split('/').map(Number);
cases = cases.filter((_, i) => i % parts === part - 1);

const lab = await openLab();
const tally = {}, failures = [];
const queue = [...cases];
await Promise.all(Array.from({ length: args.includes('--ai') ? Number(flag('--parallel') ?? 6) : 1 }, async () => {
  for (let c; (c = queue.shift()); ) {
    if (flag('--pace')) await new Promise((ok) => setTimeout(ok, Number(flag('--pace'))));
    const why = await runCase(lab, c).catch((e) => `crashed: ${e.message}`);
    for (const k of ['all', `language ${c.language}`, `expected ${c.gold.action}`]) {
      tally[k] ??= { ok: 0, of: 0 };
      tally[k].of++;
      if (!why) tally[k].ok++;
    }
    if (why) failures.push({ id: c.conversation_id, language: c.language, turns: c.customer_turns, expected: c.gold.action, why });
  }
}));
for (const f of failures) console.log(`FAIL ${f.id} [${f.language}] ${f.turns.join(' | ')}\n     expected ${f.expected}: ${f.why}`);
console.table(Object.fromEntries(Object.entries(tally).sort().map(([k, v]) => [k, { correct: v.ok, total: v.of, percent: Math.round((v.ok / v.of) * 1000) / 10 }])));
const [ai] = await q(`select count(*)::int as calls, coalesce(sum(cost_usd), 0)::float8 as usd, coalesce(avg(ms), 0)::int as avg_ms, count(*) filter (where not ok)::int as failed from ai_calls`);
console.log('AI:', ai, 'TMS writes:', lab.tms.stats.writes.length);
if (flag('--out')) await writeFile(flag('--out'), JSON.stringify({ file: file.split(/[\\/]/).pop(), ai: args.includes('--ai'), tally, ai_usage: ai, failures: failures.length }, null, 2));
lab.close();
const percent = (tally.all.ok / tally.all.of) * 100;
process.exit(percent < Number(flag('--min') ?? 0) ? 1 : 0);
