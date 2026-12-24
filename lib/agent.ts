import { randomUUID } from 'node:crypto';
import { readWithAi } from './ai.ts';
import { SLOTS, checkSlot, formatDay, isDate, type Lang } from './clock.ts';
import { hash } from './crypto.ts';
import { one, q, type Row } from './db.ts';
import { afterWrite, decide, handover, newState, openingFor, type Decision, type Say, type State } from './decide.ts';
import { findAddress, mask, PLACE, type AddressParts } from './privacy.ts';
import { PAYMENT_NAME, SLOT_NAME, breaksPromiseRule, render } from './replies.ts';
import { isStop, plainAnswer, readWithRules, type Reading } from './rules.ts';
import { Tms, TmsUnavailable, type ShipmentView } from './tms.ts';
import { logEvent, writeOnce, type Action } from './writes.ts';

export type Source = 'live' | 'try' | 'eval' | 'sim';
const ALL_ACTIONS = ['reattempt', 'address', 'prepaid', 'rto'];
const CONTACT = process.env.OPS_CONTACT ?? 'ndr-desk@dellivery.example';

export async function saveShipments(tenantId: string, ndrs: Row[]) {
  if (!ndrs.length) return;
  const rows = ndrs.map((n) => ({
    awb: n.awb, ndr_id: n.ndr_id, brand: n.brand, reason_code: n.reason_code, courier_remark: n.courier_remark, attempt_no: n.attempt_no,
    attempted_at: n.attempted_at, payment_mode: n.payment_mode, cod_amount: n.cod_amount, customer_name: n.customer?.name, phone: n.customer?.phone,
    phone_hash: n.customer?.phone ? hash(n.customer.phone) : null, preferred_language: n.customer?.preferred_language, address: n.address, items: n.items ?? [],
  }));
  await q(
    `with fresh as (
       insert into shipments (tenant_id, awb, ndr_id, brand, reason_code, courier_remark, attempt_no, attempted_at, payment_mode, cod_amount, customer_name, phone, phone_hash, preferred_language, address, items)
       select $1, awb, ndr_id, brand, reason_code, courier_remark, attempt_no, attempted_at, payment_mode, cod_amount, customer_name, phone, phone_hash, preferred_language, address, items
       from jsonb_to_recordset($2::jsonb) as x(awb text, ndr_id text, brand text, reason_code text, courier_remark text, attempt_no int, attempted_at timestamptz, payment_mode text,
         cod_amount int, customer_name text, phone text, phone_hash text, preferred_language text, address jsonb, items jsonb)
       on conflict (tenant_id, awb) do nothing returning tenant_id, awb, attempted_at, reason_code)
     insert into events (tenant_id, awb, at, kind, detail) select tenant_id, awb, attempted_at, 'ndr_received', reason_code from fresh`,
    [tenantId, JSON.stringify(rows)],
  );
}

/** Falls back to the language of the city when the customer has none on file. */
export function openingLanguages(preferred: string | null, city: string, allowed: string[]): Lang[] {
  if (preferred && allowed.includes(preferred)) return [preferred as Lang];
  const local: Lang = ['Chennai', 'Coimbatore'].includes(city) ? 'ta' : 'hi';
  return allowed.includes(local) ? ['en', local] : ['en'];
}

const brandOf = async (brand: string) =>
  (await one('select tone, actions, languages from brand_config where brand = $1', [brand])) ?? { tone: 'friendly', actions: ALL_ACTIONS, languages: ['en', 'hi', 'hinglish', 'ta'] };

function varsFor(s: Row, lang: Lang, state: State, say: Say): Record<string, string> {
  const draft = state.draft?.action === 'address' ? state.draft : null;
  return {
    name: String(s.customer_name ?? '').split(' ')[0], brand: s.brand, contact: CONTACT,
    item: (s.items as Row[]).map((i) => i.name).join(', ') || 'parcel',
    amount: String(s.cod_amount ?? 0), payment: PAYMENT_NAME[s.payment_mode === 'COD' ? 'cod' : 'online'][lang],
    ...(say.day ? { day: formatDay(say.day, lang) } : {}), ...(say.slot ? { slot: SLOT_NAME[say.slot][lang] } : {}), ...(say.pincode ? { pincode: say.pincode } : {}),
    ...(draft ? { address: [draft.line1, draft.landmark, `${s.address.city} ${draft.pincode ?? ''}`.trim()].filter(Boolean).join(', ') } : {}),
  };
}
/** The shipment plus the tone its brand chose, so that every sentence about it uses that tone. */
export const shipmentOf = (tenantId: string, awb: string) =>
  one(`select s.*, coalesce(b.tone, 'friendly') as tone from shipments s left join brand_config b using (brand) where s.tenant_id = $1 and s.awb = $2`, [tenantId, awb]);
export const speak = (s: Row, lang: Lang, state: State, says: Say[]) => says.map((x) => render(x.key, lang, varsFor(s, lang, state, x), s.tone)).join(' ');

export async function openingMessage(s: Row): Promise<{ text: string; language: Lang }> {
  const b = await brandOf(s.brand);
  const langs = openingLanguages(s.preferred_language, s.address.city, b.languages);
  const says: Say[] = [{ key: 'hello' }, { key: openingFor(s.reason_code) }];
  return { text: langs.map((l) => speak(s, l, newState(), says)).join('\n\n'), language: langs[0] };
}

export async function addMessage(conversationId: string, sender: 'bot' | 'customer' | 'ops', text: string) {
  await q('insert into messages (conversation_id, sender, text) values ($1, $2, $3)', [conversationId, sender, text]);
  await q(`update conversations set ${sender === 'customer' ? 'last_customer_at' : 'last_bot_at'} = now() where id = $1`, [conversationId]);
}

/** Starts a chat for one failed delivery, straight from the TMS. */
export async function startFromTms(tenantId: string, awb: string, source: Source) {
  const tms = new Tms(tenantId, { onRetry: (d) => logEvent(tenantId, awb, 'tms_retry', d) });
  const [ndr, view] = await Promise.all([tms.ndr(awb), tms.shipment(awb)]);
  if (!ndr) return null;
  await saveShipments(tenantId, [ndr]);
  await saveView(tenantId, view);
  return startConversation(tenantId, awb, source);
}
const saveView = (tenantId: string, v: ShipmentView) =>
  q('update shipments set status = $3, next_attempt = $4::jsonb, payment_mode = $5, opted_out = $6 where tenant_id = $1 and awb = $2',
    [tenantId, v.awb, v.status, JSON.stringify(v.next_attempt ?? null), v.payment_mode, v.opted_out]);

export async function startConversation(tenantId: string, awb: string, source: Source) {
  const s = (await shipmentOf(tenantId, awb))!;
  const id = randomUUID();
  const { text, language } = await openingMessage(s);
  const state = newState();
  const silent = s.opted_out || (source === 'live' && (await one('select 1 as x from opt_outs where phone_hash = $1', [s.phone_hash])));
  if (silent) state.stage = 'stopped';
  // Someone already settled this shipment, so the bot must not book it again.
  if (s.status === 'REATTEMPT_SCHEDULED') Object.assign(state, { stage: 'done', ask: null, done: ['reattempt'] });
  if (s.status === 'RTO_CONFIRMED') Object.assign(state, { stage: 'done', ask: null, done: ['rto'] });
  const made = await one(
    `insert into conversations (id, tenant_id, awb, source, language, state, stage) values ($1,$2,$3,$4,$5,$6::jsonb,$7) on conflict do nothing returning id`,
    [id, tenantId, awb, source, language, JSON.stringify(state), state.stage]);
  if (!made || silent) return { id, messages: [] as string[] };
  const first = state.done.length ? speak(s, language, state, [{ key: 'order_info' }, { key: 'all_set' }]) : text;
  await addMessage(id, 'bot', first);
  await logEvent(tenantId, awb, 'contacted', `First message sent (${language})`);
  return { id, messages: [first] };
}

/** One turn at a time per conversation, even if two requests arrive together. */
async function lock(id: string) {
  for (let i = 0; i < 240; i++) {
    const row = await one(
      `update conversations set busy_until = clock_timestamp() + interval '3 minutes' where id = $1 and (busy_until is null or busy_until < clock_timestamp()) returning *`, [id]);
    if (row) return row;
    if (!(await one('select 1 as x from conversations where id = $1', [id]))) return null;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Conversation is busy');
}

/** Works out what the message means. Private details stay on our side; the AI sees only masked text. */
export async function understand(text: string, state: State, s: Row, conversationId: string, lastQuestion: string): Promise<{ reading: Reading; address: AddressParts }> {
  const rules = readWithRules(text);
  if (isStop(text) || plainAnswer(text)) return { reading: rules, address: {} };

  const askedForAddress = state.ask === 'line1' || state.ask === 'landmark' || state.ask === 'pincode';
  // "Cancel it" is not a street name, even when we just asked for the street.
  const freeText = askedForAddress && ['unclear', 'address', 'question', 'wants_it'].includes(rules.intent);
  const address = findAddress(text, askedForAddress && (freeText || state.ask === 'pincode') ? state.ask : null);
  // A number and a word is not yet an address: "knock off 200 and I'll take it". Unasked, it also needs a place word, a landmark or a pincode.
  if (!askedForAddress && s.reason_code !== 'ADDRESS_ISSUE' && !address.pincode && !address.landmark && !PLACE.test(text)) delete address.line1;
  const settled = ['return', 'not_ordered', 'abuse', 'delivered'].includes(rules.intent);
  if (!settled && (address.line1 || address.landmark !== undefined || address.pincode || address.badPincode)) {
    return { reading: { ...rules, intent: 'address' }, address };
  }
  const masked = mask(text, { name: s.customer_name, address: s.address });
  const sure = rules.intent === 'reschedule' && !!rules.date && !!rules.slot;
  const ai = await readWithAi(masked, { conversationId, reason: s.reason_code, lastQuestion, sure });
  return { reading: ai ?? rules, address: {} };
}

/** Handles one customer message, and returns only when every TMS write it caused is settled. */
export async function handleCustomer(conversationId: string, text: string): Promise<string[] | null> {
  const c = await lock(conversationId);
  if (!c) return null;
  try {
    const s = (await shipmentOf(c.tenant_id, c.awb))!;
    const last = await one(`select text from messages where conversation_id = $1 and sender = 'bot' order by id desc limit 1`, [conversationId]);
    await addMessage(conversationId, 'customer', text);
    await logEvent(c.tenant_id, c.awb, 'customer_message', 'Customer replied');
    if (c.stage === 'stopped') return [];
    const state = c.state as State;
    if (c.control === 'human' && !isStop(text)) return [];

    const { reading, address } = await understand(text, state, s, conversationId, mask(last?.text ?? '', { name: s.customer_name, address: s.address }));
    const brand = await brandOf(s.brand);
    const lang: Lang = reading.language && brand.languages.includes(reading.language) ? reading.language : c.language;
    let pincodeOk: boolean | null = null;
    if (address.pincode) pincodeOk = await servesPincode(c.tenant_id, c.awb, address.pincode);

    let d = decide(state, reading, { reason: s.reason_code, allowed: brand.actions, address, pincodeOk });
    let reply = speak(s, lang, d.state, d.say);
    if (d.write) {
      const result = await perform(s, d, c);
      d = result.decision;
      reply = [reply, speak(s, lang, d.state, d.say)].filter(Boolean).join(' ');
    }
    await finishTurn(c, d, lang);
    if (reply) await addMessage(conversationId, 'bot', reply);
    return reply ? [reply] : [];
  } finally {
    await q('update conversations set busy_until = null where id = $1', [conversationId]);
  }
}

async function servesPincode(tenantId: string, awb: string, pin: string) {
  try {
    const p = await new Tms(tenantId, { deadlineMs: 40_000, onRetry: (d) => logEvent(tenantId, awb, 'tms_retry', d) }).pincode(pin);
    await logEvent(tenantId, awb, 'pincode_checked', `${pin}: ${p.valid && p.serviceable ? 'we deliver here' : 'not served'}`);
    return p.valid && p.serviceable;
  } catch (e) {
    if (e instanceof TmsUnavailable) return null;
    throw e;
  }
}

async function perform(s: Row, d: Decision, c: Row): Promise<{ decision: Decision }> {
  const { action, body } = d.write!;
  if (action === 'opt_out' && c.source === 'live') await q('insert into opt_outs (phone_hash) values ($1) on conflict do nothing', [s.phone_hash]);
  const full = action === 'prepaid' ? { mode: 'prepaid' } : action === 'address' ? { ...body, city: s.address.city } : body;
  const result = await writeOnce(s as any, action, full, c.id);
  if (result.ok) return { decision: afterWrite(d.state, action) };
  // An opt-out is honoured on our side at once, whatever the TMS says.
  if (action === 'opt_out') return { decision: { state: d.state, say: [] } };
  if (result.why === 'pending') return { decision: { state: { ...d.state, stage: 'ops', ask: null }, say: [{ key: 'pending' }], handover: 'Waiting for the TMS to confirm' } };
  if (result.code === 'NOT_SERVICEABLE' && d.state.draft?.action === 'address') {
    const { pincode, ...rest } = d.state.draft;
    return { decision: { state: { ...d.state, stage: 'open', ask: 'pincode', draft: rest }, say: [{ key: 'pin_unserviceable', pincode }] } };
  }
  return { decision: handover(d.state, result.why === 'conflict' ? 'Shipment already has a booking or return' : `TMS refused: ${result.code}`) };
}

const OUTCOME: Record<Action, string> = { reattempt: 'reattempt', address: 'address', prepaid: 'prepaid', rto: 'rto', opt_out: 'opted_out' };

async function finishTurn(c: Row, d: Decision, lang: Lang) {
  const st = d.state;
  const outcome = st.stage === 'stopped' ? 'opted_out' : st.done.length ? OUTCOME[st.done.at(-1)!] : st.stage === 'closed' ? 'closed' : null;
  await q(
    `update conversations set state = $2::jsonb, stage = $3, language = $4, outcome = coalesce($5, outcome),
       resolved_at = case when $5::text is not null then coalesce(resolved_at, now()) else resolved_at end,
       human_reason = coalesce($6, human_reason) where id = $1`,
    [c.id, JSON.stringify(st), st.stage, lang, outcome, d.handover ?? null]);
  if (d.handover) await logEvent(c.tenant_id, c.awb, 'handover', d.handover);
  if (st.stage === 'closed' && c.stage !== 'closed') await logEvent(c.tenant_id, c.awb, 'closed', 'Closed politely');
}

/** Used by the background tick once a pending write has finally gone through. */
export async function announceSettled(conversationId: string, action: Action) {
  const c = await one('select * from conversations where id = $1', [conversationId]);
  if (!c || c.stage === 'stopped' || c.control === 'human' || (c.state as State).done.includes(action)) return;
  const s = (await shipmentOf(c.tenant_id, c.awb))!;
  const d = afterWrite(c.state, action);
  await finishTurn(c, d, c.language);
  await q('update conversations set human_reason = null where id = $1', [c.id]);
  await addMessage(c.id, 'bot', speak(s, c.language, d.state, d.say));
}

/** Everything a person on the desk can do. Bookings go through the same write-once path as the bot. */
export async function deskAction(id: string, input: { type: string; text?: string; date?: string; slot?: string }): Promise<{ error?: string }> {
  const c = await lock(id);
  if (!c) return { error: 'Conversation not found' };
  try {
    const s = (await shipmentOf(c.tenant_id, c.awb))!;
    const state = c.state as State;
    if (input.type === 'takeover') {
      await q("update conversations set control = 'human' where id = $1", [id]);
      await logEvent(c.tenant_id, c.awb, 'takeover', 'A person took over. The bot is paused');
      return {};
    }
    if (input.type === 'handback') {
      if (state.stage === 'ops') Object.assign(state, state.done.length ? { stage: 'done', ask: null } : { stage: 'open', ask: 'choice' });
      await q("update conversations set control = 'bot', human_reason = null, state = $2::jsonb, stage = $3 where id = $1", [id, JSON.stringify(state), state.stage]);
      await logEvent(c.tenant_id, c.awb, 'handback', 'Handed back to the bot');
      return {};
    }
    if (c.control !== 'human') return { error: 'Take over the conversation first' };
    if (state.stage === 'stopped') return { error: 'This customer said STOP. We must not message them again.' };
    if (input.type === 'send') {
      const text = input.text?.trim().slice(0, 1000);
      if (!text) return { error: 'Write a message first' };
      if (breaksPromiseRule(text)) return { error: 'This reads like a promise of a discount, refund or free delivery. We cannot promise those. Please reword it.' };
      await addMessage(id, 'ops', text);
      await logEvent(c.tenant_id, c.awb, 'desk_message', 'Desk replied');
      return {};
    }
    let action: Action, body: Record<string, unknown>;
    if (input.type === 'book') {
      const slot = SLOTS.find((x) => x === input.slot);
      if (!slot || !isDate(input.date)) return { error: 'Choose a day and a time' };
      const check = checkSlot(input.date, slot);
      if (!check.ok) return { error: check.why === 'sunday' ? 'No deliveries on Sunday' : check.why === 'past' ? 'That time has passed' : 'Only up to 3 days ahead' };
      [action, body] = ['reattempt', { date: input.date, slot }];
    } else if (input.type === 'return') [action, body] = ['rto', { reason: 'Confirmed by the desk' }];
    else return { error: 'Unknown action' };

    const result = await writeOnce(s as any, action, body, id);
    if (!result.ok) return { error: result.why === 'conflict' ? 'This parcel already has a booking or a return. A second one would send two couriers.' : result.why === 'pending' ? 'The TMS is not answering. We will keep trying with the same key.' : `The TMS refused: ${result.code}` };
    const d = afterWrite({ ...state, draft: { action, ...body } as State['draft'] }, action);
    await finishTurn(c, d, c.language);
    await addMessage(id, 'ops', speak(s, c.language, d.state, d.say));
    return {};
  } finally {
    await q('update conversations set busy_until = null where id = $1', [id]);
  }
}
