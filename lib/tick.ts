import { announceSettled, addMessage, saveShipments, startConversation } from './agent.ts';
import { one, q } from './db.ts';
import { render } from './replies.ts';
import { Tms, TmsUnavailable, tenantFor } from './tms.ts';
import { finishPending, logEvent } from './writes.ts';

const PER_PAGE = 50;
const REMIND_AFTER_MIN = 60;
const HAND_OVER_AFTER_MIN = 60;
// The pilot contacts fresh failures. Anything older when we first see it stays with the desk.
const FRESH_HOURS = 24;

/** One round of background work. Safe to call often: a second call while one is running does nothing. */
export async function tick(budgetMs = 45_000) {
  const key = process.env.TMS_API_KEY;
  if (!key) return { skipped: 'TMS_API_KEY is not set' };
  const tenantId = await tenantFor(key, 'live');
  const mine = await one(`update tenants set tick_until = now() + interval '3 minutes' where id = $1 and (tick_until is null or tick_until < now()) returning *`, [tenantId]);
  if (!mine) return { skipped: 'already running' };
  const end = Date.now() + budgetMs;
  try {
    const settled = await settlePending(end);
    const pages = await syncNdrs(tenantId, mine.sync_page, end);
    const contacted = await contactFresh(tenantId, end);
    const followed = await followUp();
    return { settled, pages, contacted, ...followed };
  } finally {
    await q('update tenants set tick_until = null where id = $1', [tenantId]);
  }
}

async function settlePending(end: number) {
  const tenants = await q(`select distinct tenant_id from tms_writes where status = 'pending' and created_at < now() - interval '2 minutes'`);
  let n = 0;
  for (const t of tenants) {
    for (const { row, result } of await finishPending(t.tenant_id, Math.min(15_000, end - Date.now()))) {
      n++;
      if (result.ok && row.conversation_id) await announceSettled(row.conversation_id, row.action);
    }
  }
  return n;
}

/**
 * First run: walk every page, remembering where we stopped.
 * After that: read only the first and last page, because new failures can only be at one end.
 */
async function syncNdrs(tenantId: string, from: number, end: number) {
  const tms = new Tms(tenantId, { background: true, deadlineMs: Math.max(1_000, end - Date.now()) });
  let pages = 0;
  try {
    if (from > 0) {
      for (let page = from; Date.now() < end - 8_000; ) {
        const res = await tms.ndrPage(page);
        pages++;
        await saveShipments(tenantId, res.data);
        page = res.next_page ?? 0;
        await q('update tenants set sync_page = $2, synced_at = now() where id = $1', [tenantId, page]);
        if (!page) break;
      }
      return pages;
    }
    const first = await tms.ndrPage(1);
    await saveShipments(tenantId, first.data);
    pages++;
    const last = Math.ceil(first.total / PER_PAGE);
    if (last > 1) {
      await saveShipments(tenantId, (await tms.ndrPage(last)).data);
      pages++;
    }
    await q('update tenants set synced_at = now() where id = $1', [tenantId]);
  } catch (e) {
    if (!(e instanceof TmsUnavailable)) throw e;
  }
  return pages;
}

async function contactFresh(tenantId: string, end: number) {
  const rows = await q(
    `select s.awb from shipments s where s.tenant_id = $1 and s.status = 'NDR' and s.attempted_at > now() - $2 * interval '1 hour'
       and not exists (select 1 from conversations c where c.tenant_id = s.tenant_id and c.awb = s.awb)
     order by s.attempted_at desc limit 100`, [tenantId, FRESH_HOURS]);
  let n = 0;
  for (const r of rows) {
    if (Date.now() > end) break;
    await startConversation(tenantId, r.awb, 'live');
    n++;
  }
  return n;
}

/** Silence: exactly one reminder, then a person takes over. Pass an id and shorter waits for the public demo. */
export async function followUp(onlyId: string | null = null, remindMin = REMIND_AFTER_MIN, handMin = HAND_OVER_AFTER_MIN) {
  const waiting = `stage in ('open', 'confirm', 'done') and state->>'ask' is not null and control = 'bot' and last_bot_at > coalesce(last_customer_at, 'epoch')
    and ($1::text is null or id = $1) and (source in ('live', 'try') or id = $1)`;
  const remind = await q(`update conversations set reminders = 1 where ${waiting} and reminders = 0 and last_bot_at < now() - $2 * interval '1 minute' returning id, tenant_id, awb, language`, [onlyId, remindMin]);
  for (const c of remind) {
    const s = (await one('select brand from shipments where tenant_id = $1 and awb = $2', [c.tenant_id, c.awb]))!;
    await addMessage(c.id, 'bot', render('reminder', c.language, { brand: s.brand }));
    await logEvent(c.tenant_id, c.awb, 'reminder', 'One reminder sent');
  }
  const hand = await q(
    `update conversations set stage = 'ops', state = jsonb_set(state, '{stage}', '"ops"'), human_reason = 'No reply after one reminder'
     where ${waiting} and reminders = 1 and last_bot_at < now() - $2 * interval '1 minute' returning tenant_id, awb`, [onlyId, handMin]);
  for (const c of hand) await logEvent(c.tenant_id, c.awb, 'handover', 'No reply after one reminder');
  return { reminded: remind.length, handed: hand.length };
}
