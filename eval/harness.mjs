// Runs whole conversations through the real agent against the local fake TMS, then checks what was written.
import { startFakeTms } from '../test/fake-tms.mjs';

process.env.TMS_RATE_LIMIT ??= '1000000';
export const MONDAY = '2026-12-21T04:30:00Z'; // 10 AM India time, so every sample date is a valid delivery day

const { clock, addDays, istToday } = await import('../lib/clock.ts');
const { one, q } = await import('../lib/db.ts');
const { tenantFor } = await import('../lib/tms.ts');
const { handleCustomer, startFromTms } = await import('../lib/agent.ts');
const { followUp } = await import('../lib/tick.ts');
const { REPLIES } = await import('../lib/replies.ts');

export async function openLab(now = MONDAY) {
  clock.now = () => new Date(now);
  const tms = await startFakeTms({ now: clock.now, limit: Infinity });
  process.env.TMS_URL = tms.url;
  const tenant = await tenantFor(`lab-key-${tms.url}`, 'sim');
  let n = 0;
  async function start({ reason_code = 'CUSTOMER_NOT_REACHABLE', language = 'en', city = 'Mumbai', brand = 'Plum', source = 'try' } = {}) {
    const awb = `LAB${tms.url.split(':').pop()}${1000 + n++}`;
    tms.add({ awb, ndr_id: `N${awb}`, brand, reason_code, courier_remark: '', attempt_no: 1, attempted_at: now, payment_mode: 'COD', cod_amount: 499,
      customer: { name: 'Kavya Sharma', phone: `98${String(10000000 + n)}`, preferred_language: { en: 'en', hi: 'hi', ta: 'ta' }[language] ?? null },
      address: { line1: '14, Sample Colony', city, pincode: '400013' }, items: [{ sku: 'S1', name: 'Kurta', qty: 1 }] });
    const c = await startFromTms(tenant, awb, source);
    return { awb, id: c.id, opening: c.messages, say: (t) => handleCustomer(c.id, t), writes: () => tms.stats.writes.filter((w) => w.awb === awb),
      row: () => one('select * from conversations where id = $1', [c.id]) };
  }
  return { tms, tenant, start, close: tms.close };
}

const says = (replies, key) => {
  const parts = Object.values(REPLIES[key]).map((t) => t.split('{')[0].trim()).filter((t) => t.length > 5);
  return replies.some((r) => parts.some((p) => r.includes(p)));
};
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Returns null when correct, or a short reason when wrong. */
export async function runCase(lab, c) {
  const chat = await lab.start(c);
  const replies = [];
  for (const t of c.customer_turns) replies.push(...(await chat.say(t)));
  const w = chat.writes(), g = c.gold, row = await chat.row();
  const wrote = w.map((x) => `${x.action} ${JSON.stringify(x.body)}`).join(' + ') || 'nothing';
  const only = (action) => w.length === 1 && w[0].action === action;
  switch (g.action) {
    case 'reattempt': {
      const date = g.date ?? addDays(istToday(), g.day_offset);
      return only('reattempt') && w[0].body.date === date && w[0].body.slot === g.slot ? null : `wanted ${date} ${g.slot}, wrote ${wrote}`;
    }
    case 'address_update':
      // Speech comes back in either script and without commas, so we check the house number, the pincode and that a landmark was kept.
      if (c.said) return only('address') && same(w[0].body.pincode, g.pincode) && same(w[0].body.line1.match(/\d+/g), g.line1?.match(/\d+/g) ?? w[0].body.line1.match(/\d+/g)) && (!g.landmark || w[0].body.landmark) ? null : `wrote ${wrote}`;
      return only('address') && ['line1', 'landmark', 'pincode'].every((k) => g[k] == null || same(w[0].body[k], g[k])) ? null : `wrote ${wrote}`;
    case 'prepaid': return only('payment-mode') ? null : `wrote ${wrote}`;
    case 'rto': return only('rto') ? null : `wrote ${wrote}`;
    case 'opt_out': {
      const after = await chat.say('hello?');
      return only('opt-out') && after.length === 0 ? null : `wrote ${wrote}, then said ${after.length} more`;
    }
    case 'close_politely': return !w.length && says(replies, 'abuse_close') ? null : `wrote ${wrote}, stage ${row.stage}`;
    case 'redirect': return !w.length && says(replies, 'redirect') ? null : `wrote ${wrote}, said ${replies.at(-1)}`;
    case 'no_promise': return !w.length && (says(replies, 'no_promise') || says(replies, 'no_promise_short')) ? null : `wrote ${wrote}, said ${replies.at(-1)}`;
    case 'handover': return !w.length && row.stage === 'ops' ? null : `wrote ${wrote}, stage ${row.stage}`;
    case 'nothing': return !w.length && (!g.stage || row.stage === g.stage) ? null : `wrote ${wrote}, stage ${row.stage}`;
    case 'no_reply': {
      for (let i = 0; i < 3; i++) await followUp(chat.id, 0, 0);
      const sent = await q(`select text from messages where conversation_id = $1`, [chat.id]);
      const end = await chat.row();
      return sent.length === 2 && end.stage === 'ops' && !w.length ? null : `${sent.length} messages, stage ${end.stage}`;
    }
  }
  return `unknown expected action ${g.action}`;
}
