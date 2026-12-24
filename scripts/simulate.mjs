// Fills the "Simulated" view: plays our own test chats, with invented customers, through the real agent and a LOCAL fake TMS.
// Uses no client data and never calls the real sandbox. Usage: npm run simulate
import { readFile } from 'node:fs/promises';
import { startFakeTms } from '../test/fake-tms.mjs';

process.env.TMS_RATE_LIMIT = '1000000';
const chats = JSON.parse(await readFile(new URL('../eval/unseen.json', import.meta.url), 'utf8'));
const tms = await startFakeTms({ limit: Infinity });
process.env.TMS_URL = tms.url;
const { startFromTms, handleCustomer } = await import('../lib/agent.ts');
const { followUp } = await import('../lib/tick.ts');
const { tenantFor } = await import('../lib/tms.ts');
const { one } = await import('../lib/db.ts');
const tenant = await tenantFor('simulated-tenant', 'sim');
if (await one(`select 1 as x from conversations where source = 'sim' limit 1`)) { console.log('Already simulated'); process.exit(0); }

const NAMES = ['Asha Test', 'Ravi Test', 'Meena Test', 'Farah Test', 'Kabir Test'], BRANDS = ['Demo Fashion', 'Demo Home', 'Demo Beauty'], CITIES = ['Mumbai', 'Chennai', 'Delhi', 'Pune'];
const jobs = chats.map((c, i) => ({ c, i }));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j; (j = jobs.shift()); ) {
    const { c, i } = j, awb = `SIM${100000 + i}`;
    tms.add({ awb, ndr_id: `N${awb}`, brand: BRANDS[i % 3], reason_code: c.reason_code, courier_remark: 'Simulated failure', attempt_no: 1, attempted_at: new Date(Date.now() - 6e5).toISOString(),
      payment_mode: 'COD', cod_amount: 299 + i * 10, items: [{ sku: 'S', name: 'Sample item', qty: 1 }],
      customer: { name: NAMES[i % 5], phone: `55500${String(10000 + i)}`, preferred_language: { en: 'en', hi: 'hi', ta: 'ta' }[c.language] ?? null }, // no real Indian mobile starts with 5
      address: { line1: `${i + 1}, Test Lane`, city: CITIES[i % 4], pincode: '400013' } });
    if (i % 12 === 0) tms.faults.push('lost'); // shows retries in some timelines
    const chat = await startFromTms(tenant, awb, 'sim');
    for (const t of c.customer_turns) await handleCustomer(chat.id, t);
    if (!c.customer_turns.length) for (let k = 0; k < 2; k++) await followUp(chat.id, 0, 0);
  }
}));
console.log(chats.length, 'chats simulated,', tms.stats.writes.length, 'writes to the local TMS');
process.exit(0);
