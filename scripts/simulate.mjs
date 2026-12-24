// Fills the "Simulated" view: replays the client's sample chats through the real agent, against the LOCAL fake TMS.
// Never calls the real sandbox. Usage: PACK_DIR=... npm run simulate
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { startFakeTms } from '../test/fake-tms.mjs';

process.env.TMS_RATE_LIMIT = '1000000';
const read = async (f) => (await readFile(path.join(process.env.PACK_DIR, f), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
const [chats, ndrs] = await Promise.all([read('sample_conversations.jsonl'), read('ndr_events.jsonl')]);
const tms = await startFakeTms({ limit: Infinity });
process.env.TMS_URL = tms.url;
const { startFromTms, handleCustomer } = await import('../lib/agent.ts');
const { followUp } = await import('../lib/tick.ts');
const { tenantFor } = await import('../lib/tms.ts');
const { one } = await import('../lib/db.ts');
const tenant = await tenantFor('simulated-tenant', 'sim');
if (await one(`select 1 as x from conversations where source = 'sim' limit 1`)) { console.log('Already simulated'); process.exit(0); }

const jobs = chats.map((c, i) => ({ c, i }));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j; (j = jobs.shift()); ) {
    const { c, i } = j, n = ndrs[i], awb = `SIM${100000 + i}`;
    tms.add({ ...n, awb, ndr_id: `N${awb}`, brand: c.brand, reason_code: c.reason_code, attempted_at: new Date(Date.now() - 6e5).toISOString(),
      customer: { ...n.customer, preferred_language: { en: 'en', hi: 'hi', ta: 'ta' }[c.language] ?? null }, address: { ...n.address, city: c.city } });
    if (i % 12 === 0) tms.faults.push('lost'); // show retries in some timelines
    const chat = await startFromTms(tenant, awb, 'sim');
    for (const t of c.customer_turns) await handleCustomer(chat.id, t);
    if (!c.customer_turns.length) for (let k = 0; k < 2; k++) await followUp(chat.id, 0, 0);
  }
}));
console.log(chats.length, 'chats simulated,', tms.stats.writes.length, 'writes to the local TMS');
process.exit(0);
