import { announceSettled, addMessage, saveShipments, saveView, shipmentOf, speak, startConversation } from './agent.ts';
import { endRinging, ring } from './call.ts';
import { one, q } from './db.ts';
import { Tms, TmsUnavailable, tenantFor } from './tms.ts';
import { voiceOn } from './voice.ts';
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
    await q(`delete from rate_hits where at < now() - interval '1 day'`);
    const settled = await settlePending(end);
    const pages = await syncNdrs(tenantId, mine.sync_page, end);
    const contacted = await contactFresh(tenantId, end);
    const followed = await followUp();
    return { settled, pages, contacted, ...followed };
  } finally {
    await q('update tenants set tick_until = null where id = $1', [tenantId]);
  }
}

/** The schedule on GitHub can run late, so an open desk also keeps things moving. At most one extra round every 15 minutes. */
export async function tickIfDue() {
  const key = process.env.TMS_API_KEY;
  if (!key) return;
  const due = await one(`select 1 as x from tenants where id = $1 and (tick_until is null or tick_until < now())
    and (synced_at is null or synced_at < now() - case when sync_page > 1 then interval '90 seconds' else interval '15 minutes' end)`, [await tenantFor(key, 'live')]);
  if (due) await tick();
}

async function settlePending(end: number) {
  const tenants = await q(`select distinct tenant_id from tms_writes where status = 'pending' and created_at < now() - interval '2 minutes'`);
  let n = 0;
  for (const t of tenants) {
    for (const { row, result } of await finishPending(t.tenant_id, Math.min(15_000, end - Date.now()))) {
      n++;
      if (row.conversation_id) await announceSettled(row.conversation_id, row.action, result.ok ? undefined : result.why === 'rejected' ? result.code : 'unknown');
    }
  }
  return n;
}

/**
 * First run: walk every page, remembering where we stopped.
 * After that: read inwards from both ends, because new failures can only be at one end, and stop at a page with nothing new.
 * If time runs out before that page, the next round walks every page again, so nothing is lost.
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
    const first = await tms.ndrPage(1), last = Math.ceil(first.total / PER_PAGE);
    pages++;
    let fresh = await saveShipments(tenantId, first.data), low = 1, cut = false;
    while (fresh && low < last && !(cut = Date.now() > end - 8_000)) {
      fresh = await saveShipments(tenantId, (await tms.ndrPage(++low)).data);
      pages++;
    }
    for (let page = last; page > low && !cut; page--) {
      if (Date.now() > end - 8_000) { cut = true; break; }
      pages++;
      if (!(await saveShipments(tenantId, (await tms.ndrPage(page)).data))) break;
    }
    if (cut) await q('update tenants set sync_page = 1 where id = $1', [tenantId]);
    await q('update tenants set synced_at = now() where id = $1', [tenantId]);
  } catch (e) {
    if (!(e instanceof TmsUnavailable)) throw e;
  }
  return pages;
}

/** Asks the TMS, because someone may have settled the parcel since we last looked. Null means no answer. */
async function stillWaiting(tenantId: string, awb: string, end = Date.now() + 10_000): Promise<boolean | null> {
  try {
    const view = await new Tms(tenantId, { background: true, deadlineMs: Math.max(1_000, end - Date.now()) }).shipment(awb);
    await saveView(tenantId, view);
    return view.status === 'NDR';
  } catch (e) {
    if (e instanceof TmsUnavailable) return null;
    throw e;
  }
}

async function contactFresh(tenantId: string, end: number) {
  const rows = await q(
    `select s.awb from shipments s where s.tenant_id = $1 and s.status = 'NDR' and s.attempted_at > now() - $2 * interval '1 hour'
       and not exists (select 1 from conversations c where c.tenant_id = s.tenant_id and c.awb = s.awb and c.ndr_id = s.ndr_id)
     order by s.attempted_at desc limit 100`, [tenantId, FRESH_HOURS]);
  let n = 0;
  for (const r of rows) {
    if (Date.now() > end) break;
    const waiting = await stillWaiting(tenantId, r.awb, end);
    if (waiting === null) break; // the TMS is not answering, so the next round tries again
    if (!waiting) continue;
    await startConversation(tenantId, r.awb, 'live');
    n++;
  }
  return n;
}

/** Silence: exactly one reminder, then one call, then a person takes over. Pass an id and shorter waits for the public demo. */
export async function followUp(onlyId: string | null = null, remindMin = REMIND_AFTER_MIN, handMin = HAND_OVER_AFTER_MIN) {
  const waiting = `stage in ('open', 'confirm', 'done') and state->>'ask' is not null and control = 'bot' and last_bot_at > coalesce(last_customer_at, 'epoch')
    and ($1::text is null or id = $1) and (source in ('live', 'try') or id = $1)`;
  const remind = await q(`update conversations set reminders = 1 where ${waiting} and reminders = 0 and last_bot_at < now() - $2 * interval '1 minute' returning id, tenant_id, awb, language, state, source`, [onlyId, remindMin]);
  for (const c of remind) {
    if (c.source === 'live' && !(c.state.done ?? []).length && (await stillWaiting(c.tenant_id, c.awb)) === false) {
      await q(`update conversations set stage = 'closed', state = state || '{"stage":"closed","ask":null}' where id = $1`, [c.id]);
      await logEvent(c.tenant_id, c.awb, 'closed', 'Already settled in the TMS, so no reminder was sent');
      continue;
    }
    await addMessage(c.id, 'bot', speak((await shipmentOf(c.tenant_id, c.awb))!, c.language, c.state, [{ key: 'reminder' }]));
    await logEvent(c.tenant_id, c.awb, 'reminder', 'One reminder sent');
  }
  await endRinging();
  // Only browser chats can ring. Live shipments go straight to the desk until the pilot has a phone line.
  const rings = voiceOn() ? `(source = 'try' and call is null)` : 'false';
  const call = await q(`select id from conversations where ${waiting} and reminders = 1 and ${rings} and last_bot_at < now() - $2 * interval '1 minute'`, [onlyId, handMin]);
  for (const c of call) await ring(c.id, 'No reply to the reminder');
  const hand = await q(
    `update conversations set stage = 'ops', state = jsonb_set(state, '{stage}', '"ops"'), human_reason = case when call is null then 'No reply after one reminder' else 'No reply to the reminder or the call' end
     where ${waiting} and reminders = 1 and not ${rings} and call is distinct from 'ringing' and last_bot_at < now() - $2 * interval '1 minute' returning tenant_id, awb, human_reason`, [onlyId, handMin]);
  for (const c of hand) await logEvent(c.tenant_id, c.awb, 'handover', c.human_reason);
  return { reminded: remind.length, called: call.length, handed: hand.length };
}
