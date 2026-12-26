import { one, q } from './db.ts';
import { digest } from './crypto.ts';
import { Tms, TmsRejected, TmsUnavailable, type ShipmentView } from './tms.ts';

export type Action = 'reattempt' | 'address' | 'prepaid' | 'rto' | 'opt_out';
export type WriteResult = { ok: true } | { ok: false; why: 'conflict' | 'rejected' | 'pending'; code?: string };

const PATH: Record<Action, string> = { reattempt: 'reattempt', address: 'address', prepaid: 'payment-mode', rto: 'rto', opt_out: 'opt-out' };
// A re-attempt and a return share one place in the table. The TMS would accept both; the database will not.
const groupOf = (a: Action) => (a === 'reattempt' || a === 'rto' ? 'final' : a);

export const logEvent = (tenantId: string, awb: string, kind: string, detail = '') =>
  q('insert into events (tenant_id, awb, kind, detail) values ($1, $2, $3, $4)', [tenantId, awb, kind, detail]);

export function describe(action: Action, body: Record<string, any>) {
  if (action === 'reattempt') return `Re-attempt ${body.date} ${body.slot}`;
  if (action === 'address') return `Address updated, ${body.city ?? ''} ${body.pincode}`;
  if (action === 'prepaid') return 'Switched to prepaid, TMS sends the link';
  if (action === 'rto') return `Return confirmed: ${body.reason}`;
  return 'Opted out of messages';
}

/**
 * Writes one outcome to the TMS exactly once.
 * 1. Save the intent first. The unique row means two servers can never both start a booking.
 * 2. Send it with a key made from the NDR and the content, so every retry carries the same key.
 *    An address may be corrected again later. Each correction gets a new number in its key, or the TMS would replay the old answer.
 * 3. If we run out of time the row stays pending and the background tick finishes it with that key.
 */
export async function writeOnce(
  s: { tenant_id: string; awb: string; ndr_id: string }, action: Action, body: Record<string, unknown>,
  conversationId: string | null, deadlineMs?: number,
): Promise<WriteResult> {
  const grp = groupOf(action);
  const idem = `${s.ndr_id}:${action}:${digest(body)}`;
  const claimed = await one(
    `insert into tms_writes (tenant_id, awb, ndr_id, conversation_id, grp, action, body, idem_key) values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
     on conflict (tenant_id, ndr_id, grp) do update set action = excluded.action, body = excluded.body, status = 'pending', error = null, rev = tms_writes.rev + 1, idem_key = excluded.idem_key || ':' || (tms_writes.rev + 1)
       where tms_writes.status = 'rejected' or (tms_writes.grp = 'address' and tms_writes.status = 'done' and tms_writes.body <> excluded.body)
     returning idem_key`,
    [s.tenant_id, s.awb, s.ndr_id, conversationId, grp, action, JSON.stringify(body), idem],
  );
  let sendKey: string = claimed?.idem_key;
  if (!claimed) {
    const old = await one('select idem_key, status from tms_writes where tenant_id = $1 and ndr_id = $2 and grp = $3', [s.tenant_id, s.ndr_id, grp]);
    if (!old || (old.idem_key !== idem && !old.idem_key.startsWith(`${idem}:`))) return { ok: false, why: 'conflict' };
    sendKey = old.idem_key;
    if (old.status === 'done') return { ok: true };
  }
  // Only a visitor's chat on /try can ask for the drill, never a live parcel.
  const drill = !!conversationId && !!(await one("select 1 as x from conversations where id = $1 and drill and source = 'try'", [conversationId]));
  return send(s, action, body, sendKey, deadlineMs, drill);
}

async function send(s: { tenant_id: string; awb: string; ndr_id: string }, action: Action, body: Record<string, unknown>, idem: string, deadlineMs?: number, drill = false): Promise<WriteResult> {
  const note = (kind: string, detail: string) => logEvent(s.tenant_id, s.awb, kind, detail);
  const tms = new Tms(s.tenant_id, { deadlineMs, loseReplies: drill ? 1 : 0, onRetry: (d) => note('tms_retry', d) });
  const settle = (status: string, error: string | null = null) =>
    one(`update tms_writes set status = $1, error = $2, done_at = now() where tenant_id = $3 and idem_key = $4 and status = 'pending' returning id`, [status, error, s.tenant_id, idem]);
  try {
    const view: ShipmentView = await tms.call('POST', `/v1/shipments/${encodeURIComponent(s.awb)}/${PATH[action]}`, body, idem);
    const first = await settle('done');
    await q('update shipments set status = $3, next_attempt = $4::jsonb, address = $5::jsonb, payment_mode = $6, payment_link = $7, opted_out = $8 where tenant_id = $1 and awb = $2',
      [s.tenant_id, s.awb, view.status, JSON.stringify(view.next_attempt), JSON.stringify(view.address), view.payment_mode, view.payment_link ?? null, view.opted_out]);
    if (first) await note('tms_write', `${describe(action, body)}. Confirmed by TMS`);
    if (drill) await prove(s, action, tms.sent);
    return { ok: true };
  } catch (e) {
    if (e instanceof TmsRejected) {
      await settle('rejected', e.code);
      await note('tms_rejected', `TMS refused: ${e.code}`);
      return { ok: false, why: 'rejected', code: e.code };
    }
    if (!(e instanceof TmsUnavailable)) throw e;
    await note('tms_pending', 'TMS did not answer in time. Will retry with the same key');
    return { ok: false, why: 'pending' };
  }
}

const TMS_EVENT: Partial<Record<Action, string>> = { reattempt: 'REATTEMPT_SCHEDULED', address: 'ADDRESS_UPDATED', rto: 'RTO_CONFIRMED' };
/** After a drill, count in the TMS's own timeline. Our word for it would prove nothing. */
async function prove(s: { tenant_id: string; awb: string }, action: Action, sent: number) {
  const name = TMS_EVENT[action];
  if (!name) return;
  try {
    const { timeline = [] } = (await new Tms(s.tenant_id, { deadlineMs: 20_000 }).shipment(s.awb)) as { timeline?: { event: string }[] };
    await logEvent(s.tenant_id, s.awb, 'proof', `Sent ${sent} times with one key. The TMS timeline shows it ${timeline.filter((e) => e.event === name).length} time`);
  } catch (e) {
    if (!(e instanceof TmsUnavailable)) throw e; // the booking itself is safe, only the check could not be made
  }
}

/** Finishes writes that a request had to give up on. Returns the ones that are now settled. */
export async function finishPending(tenantId: string, deadlineMs: number) {
  const rows = await q(
    `select * from tms_writes where tenant_id = $1 and status = 'pending' and created_at < now() - interval '2 minutes' order by id limit 10`, [tenantId]);
  const settled: { row: any; result: WriteResult }[] = [];
  const end = Date.now() + deadlineMs;
  for (const row of rows) {
    if (Date.now() > end) break;
    const result = await send(row as any, row.action, row.body, row.idem_key, end - Date.now());
    if (result.ok || result.why === 'rejected') settled.push({ row, result });
  }
  return settled;
}
