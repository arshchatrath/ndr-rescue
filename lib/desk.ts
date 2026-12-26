import { one, q } from './db.ts';
import { voiceOn } from './voice.ts';

export const STATUSES = {
  needs_human: 'Needs a person', with_human: 'With a person', waiting: 'Waiting for customer', fixed: 'Fix saved',
  returned: 'Returned', opted_out: 'Opted out', closed: 'Closed', backlog: 'Not contacted',
} as const;
export type Status = keyof typeof STATUSES;
export const REASONS: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Not reachable', ADDRESS_ISSUE: 'Address problem', COD_NOT_READY: 'Cash not ready',
  CUSTOMER_REFUSED: 'Refused', FUTURE_DELIVERY_REQUESTED: 'Asked for later',
};
export const LANGUAGES: Record<string, string> = { en: 'English', hi: 'Hindi', hinglish: 'Hinglish', ta: 'Tamil' };
export const SOURCES: Record<string, string> = { live: 'Live', try: 'Try page', eval: 'Grader', sim: 'Simulated' };

const STATUS_SQL = `case
  when c.id is null then 'backlog' when c.control = 'human' then 'with_human' when c.stage = 'ops' then 'needs_human' when c.stage = 'stopped' then 'opted_out'
  when c.outcome = 'rto' then 'returned' when c.outcome in ('reattempt', 'address', 'prepaid') then 'fixed' when c.stage = 'closed' then 'closed' else 'waiting' end`;
// Rescued means a new visit is booked in the TMS. A corrected address or an online payment alone does not send a courier.
const RESCUED = `(c.state->'done' ? 'reattempt')`;
const OPTED_OUT = `(c.stage = 'stopped')`, CLOSED = `(c.stage = 'closed')`;

export const PAGE = 50;
export interface Filters { status?: string; reason?: string; brand?: string; language?: string; source?: string; search?: string; page?: number }

export async function listShipments(f: Filters) {
  // % and _ are search signs in SQL, so they are taken out of what people type.
  const args = [f.reason || null, f.brand || null, f.language || null, f.source || null, f.search ? f.search.replace(/[%_\\]/g, '') : null];
  const base = `select s.tenant_id, s.awb, s.brand, s.reason_code, s.attempted_at, split_part(s.customer_name, ' ', 1) as name, right(s.phone, 2) as phone_end, s.address->>'city' as city,
      c.id, c.language, c.source, c.human_reason, c.started_at, ${STATUS_SQL} as status, greatest(c.last_bot_at, c.last_customer_at, s.attempted_at) as touched
    from shipments s left join conversations c on c.tenant_id = s.tenant_id and c.awb = s.awb and (c.ndr_id = s.ndr_id or c.ndr_id is null)
    where ($1::text is null or s.reason_code = $1) and ($2::text is null or s.brand = $2) and ($3::text is null or c.language = $3) and ($4::text is null or c.source = $4)
      and ($5::text is null or s.awb ilike $5 || '%' or s.customer_name ilike '%' || $5 || '%' or (length($5) >= 4 and right(s.phone, 10) like '%' || $5))`;
  const [rows, counts, brands, sync] = await Promise.all([
    q(`with x as (${base}) select * from x where ($6::text is null or status = $6)
       order by (status = 'needs_human') desc, (status = 'with_human') desc, (status = 'backlog'), touched desc limit ${PAGE} offset $7`, [...args, f.status || null, ((f.page ?? 1) - 1) * PAGE]),
    q(`with x as (${base}) select status, count(*)::int as n from x group by status`, args),
    q('select distinct brand from shipments order by brand'),
    one(`select max(synced_at) as at from tenants where label = 'live'`),
  ]);
  return { rows, counts: Object.fromEntries(counts.map((r) => [r.status, r.n])), brands: brands.map((b) => b.brand as string), syncedAt: sync?.at as string | null };
}

const hidePhone = (p: string | null) => (p ? `${'•'.repeat(8)}${p.slice(-2)}` : '');

export async function conversationDetail(id: string, reveal: boolean) {
  const c = await one(`select c.*, ${STATUS_SQL} as status from conversations c where c.id = $1`, [id]);
  if (!c) return null;
  const [s, messages, events] = await Promise.all([
    one('select * from shipments where tenant_id = $1 and awb = $2', [c.tenant_id, c.awb]),
    q('select id, sender, text, at from messages where conversation_id = $1 order by id', [id]),
    q('select id, at, kind, detail from events where tenant_id = $1 and awb = $2 order by at, id', [c.tenant_id, c.awb]),
  ]);
  return {
    id, status: c.status as Status, control: c.control, stage: c.stage, language: c.language, source: c.source, humanReason: c.human_reason, call: c.call, voice: voiceOn(), drill: c.drill,
    shipment: { awb: s!.awb, brand: s!.brand, reason: s!.reason_code, remark: s!.courier_remark, attempt: s!.attempt_no, amount: s!.cod_amount, payment: s!.payment_mode, tms: s!.status,
      next: s!.next_attempt, name: s!.customer_name, phone: reveal ? s!.phone : hidePhone(s!.phone), city: s!.address.city,
      address: reveal ? [s!.address.line1, s!.address.landmark, s!.address.city, s!.address.pincode].filter(Boolean).join(', ') : `Hidden, ${s!.address.city}`,
      items: s!.items.map((i: any) => i.name).join(', ') },
    messages, events,
  };
}

// Shown on the page as an assumption, not as a live rate.
export const INR_PER_USD = Number(process.env.INR_PER_USD ?? 90);
/** Meta's fee for one WhatsApp service message in India, as reported in October 2026. An assumption, because the pilot has no WhatsApp line yet. */
export const WHATSAPP_INR = Number(process.env.WHATSAPP_INR ?? 0.145);

export async function metrics(source: string | null) {
  const where = `where ($1::text is null or c.source = $1) and c.last_bot_at is not null`;
  const [total, byReason, byBrand, sync] = await Promise.all([
    one(`select count(*)::int as contacted, count(*) filter (where c.last_customer_at is not null)::int as replied, count(*) filter (where c.resolved_at is not null and not ${OPTED_OUT} and not ${CLOSED})::int as resolved,
        count(*) filter (where ${OPTED_OUT})::int as opted_out, count(*) filter (where ${CLOSED})::int as closed, count(*) filter (where c.state->'done' ? 'rto')::int as returned,
        coalesce(sum((select count(*) from messages m where m.conversation_id = c.id and m.sender <> 'customer')), 0)::int as sent,
        count(c.call)::int as called, count(*) filter (where c.call in ('answered', 'ended'))::int as picked_up,
        count(*) filter (where ${RESCUED})::int as rescued, count(*) filter (where c.stage = 'ops' or c.control = 'human')::int as with_people,
        percentile_cont(0.5) within group (order by extract(epoch from c.resolved_at - c.started_at)) filter (where not ${OPTED_OUT} and not ${CLOSED}) as median_s,
        count(*) filter (where c.source = 'live' and c.started_at - s.attempted_at <= interval '30 minutes')::int as in_30, count(*) filter (where c.source = 'live')::int as live,
        coalesce((select sum(a.cost_usd) from ai_calls a join conversations c on c.id = a.conversation_id where ($1::text is null or c.source = $1)), 0)::float8 as usd
      from conversations c join shipments s on s.tenant_id = c.tenant_id and s.awb = c.awb ${where}`, [source]),
    q(`select s.reason_code as label, count(*)::int as contacted, count(*) filter (where ${RESCUED})::int as rescued from conversations c join shipments s on s.tenant_id = c.tenant_id and s.awb = c.awb ${where} group by 1 order by 2 desc`, [source]),
    q(`select s.brand as label, count(*)::int as contacted, count(*) filter (where ${RESCUED})::int as rescued from conversations c join shipments s on s.tenant_id = c.tenant_id and s.awb = c.awb ${where} group by 1 order by 2 desc`, [source]),
    one(`select max(synced_at) as at from tenants`),
  ]);
  return { total: total!, byReason, byBrand, syncedAt: sync?.at as Date | null };
}
