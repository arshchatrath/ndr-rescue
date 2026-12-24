// Checks a deployment the way the grader does: two chats, then reads the TMS to see what was written.
// Usage: APP_URL=https://... TMS_API_KEY=... node scripts/smoke.mjs   (about 15 sandbox calls)
const { APP_URL, TMS_API_KEY, TMS_URL = 'https://d2fx6o52qv8n2b.cloudfront.net' } = process.env;
const tms = async (method, path, body) => {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(TMS_URL + path, { method, headers: { authorization: `Bearer ${TMS_API_KEY}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (r.ok) return r.json();
    await new Promise((ok) => setTimeout(ok, r.status === 429 ? 1000 * Number(r.headers.get('retry-after') ?? 10) : 1000));
  }
  throw new Error(`TMS failed: ${path}`);
};
const app = async (path, body) => {
  const t = Date.now();
  const r = await fetch(APP_URL + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ms: Date.now() - t, body: await r.json().catch(() => null) };
};
async function chat(name, reason_code, language, turns, check) {
  const { awb } = await tms('POST', '/v1/sandbox/ndr', { reason_code, language, customer_name: 'Smoke Test' });
  const start = await app('/api/eval/conversations', { awb, tms_api_key: TMS_API_KEY });
  const out = [`${name}: started ${start.status} in ${start.ms} ms`, `  bot: ${start.body?.messages?.[0]?.text ?? JSON.stringify(start.body)}`];
  for (const text of turns) {
    const r = await app(`/api/eval/conversations/${start.body.conversation_id}/messages`, { text });
    out.push(`  customer: ${text}`, `  bot (${r.ms} ms): ${r.body?.messages?.map((m) => m.text).join(' ') ?? JSON.stringify(r.body)}`);
  }
  const ok = check(await tms('GET', `/v1/shipments/${awb}`));
  console.log(out.join('\n') + `\n  TMS check: ${ok ? 'correct' : 'WRONG'}`);
  if (!ok) process.exitCode = 1;
}
const events = (s, kind) => s.timeline.filter((e) => e.event === kind).length;
await Promise.all([
  chat('Hinglish booking', 'CUSTOMER_NOT_REACHABLE', null, ['kal shaam ko aa jao', 'haan sahi hai'], (s) => events(s, 'REATTEMPT_SCHEDULED') === 1 && s.next_attempt.slot === 'evening'),
  chat('Tamil address', 'ADDRESS_ISSUE', 'ta', ['எண் 12, காந்தி தெரு, பிள்ளையார் கோவில் அருகில், 641012', 'சரி'], (s) => events(s, 'ADDRESS_UPDATED') === 1 && s.address.pincode === '641012'),
]);
