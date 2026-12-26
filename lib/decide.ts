import { checkSlot, type Slot } from './clock.ts';
import type { AddressParts } from './privacy.ts';
import type { ReplyKey } from './replies.ts';
import type { Intent, Reading } from './rules.ts';
import type { Action } from './writes.ts';

export type Stage = 'open' | 'confirm' | 'done' | 'closed' | 'stopped' | 'ops';
export type Ask = 'day' | 'slot' | 'line1' | 'landmark' | 'pincode' | 'choice' | 'confirm' | 'opening' | null;
export type Draft =
  | { action: 'reattempt'; date?: string; slot?: Slot }
  | { action: 'address'; line1?: string; landmark?: string; pincode?: string; city?: string }
  | { action: 'prepaid' }
  | { action: 'rto'; reason: string };

export interface State {
  stage: Stage;
  ask: Ask;
  draft: Draft | null;
  /** A day or time the customer gave before we could use it, for example along with a new address. */
  wish: { date?: string; slot?: Slot } | null;
  /** Fixes already written to the TMS in this conversation. */
  done: Action[];
  misses: number;
  /** How often they asked for money off. The second time a person takes over. */
  haggles?: number;
  /** The phone belongs to someone else. We say sorry once and then stay quiet. */
  wrongNumber?: boolean;
}
export const newState = (): State => ({ stage: 'open', ask: 'opening', draft: null, wish: null, done: [], misses: 0 });

export interface Facts {
  reason: string;
  allowed: string[];
  address: AddressParts;
  /** null when we could not ask the TMS. The write itself is still checked by the TMS. */
  pincodeOk: boolean | null;
  /** The city of a new pincode, or null when it is in a region we cannot name. */
  city?: string | null;
}
export interface Say {
  key: ReplyKey;
  day?: string;
  slot?: Slot;
  pincode?: string;
}
export interface Decision {
  state: State;
  say: Say[];
  write?: { action: Action; body: Record<string, unknown> };
  handover?: string;
}

const MAX_MISSES = 2;

/**
 * The rulebook. Takes what we know plus what the customer meant, and returns the next step.
 * No network, no database, no AI, so every rule can be tested on its own.
 */
export function decide(prev: State, r: Reading, f: Facts): Decision {
  const s: State = structuredClone(prev);
  const intent = r.intent;

  // 1. Rules that apply at any point
  if (intent === 'stop') return { state: { ...s, stage: 'stopped', ask: null, draft: null }, say: [{ key: 'stopped' }], write: { action: 'opt_out', body: {} } };
  if (intent === 'abuse') return { state: s.stage === 'done' ? s : { ...s, stage: 'closed', ask: null, draft: null }, say: [{ key: 'abuse_close' }] };
  if (s.stage === 'ops') return { state: s, say: s.wrongNumber ? [] : [{ key: 'ops_wait' }] };
  if (intent === 'wrong_number') return { ...handover({ ...s, wrongNumber: true }, 'Wrong number. Do not message this phone'), say: [{ key: 'wrong_number' }] };
  if (intent === 'promise' && (s.haggles = (s.haggles ?? 0) + 1) >= 2) return { ...handover(s, 'Asked for a discount or refund twice'), say: [{ key: 'no_promise_short' }, { key: 'ops_handover' }] };
  if (intent === 'human') return handover(s, 'Customer asked for a person');
  if (intent === 'delivered') return handover(s, 'Customer says they already have the parcel');

  // 2. Booked or returned. Any change now could send two couriers, so a person takes it.
  if (s.done.includes('reattempt') || s.done.includes('rto')) {
    const wantsChange = ['reschedule', 'return', 'not_ordered', 'address', 'prepaid'].includes(intent) || !!f.address.line1 || !!f.address.pincode;
    if (wantsChange) return { state: { ...s, stage: 'ops', ask: null }, say: [{ key: 'already_booked' }], handover: 'Customer wants to change a finished booking' };
    if (r.asksPromise) return { state: s, say: [{ key: 'no_promise_short' }] };
    if (intent === 'question') return { state: s, say: [{ key: 'order_info' }] };
    return { state: s, say: [{ key: 'all_set' }] };
  }

  const d = step(s, intent, r, f);
  // A promise request inside another message still gets a clear no.
  if (r.asksPromise && intent !== 'promise' && !d.write) d.say.unshift({ key: 'no_promise_short' });
  if (d.state.misses > prev.misses && d.state.misses >= MAX_MISSES) return handover(s, 'Not understood twice');
  if (d.state.misses === prev.misses) d.state.misses = 0;
  return d;
}

function step(s: State, intent: Intent, r: Reading, f: Facts): Decision {
  const a = f.address;
  const gaveAddress = !!(a.line1 || a.pincode || a.badPincode || a.landmark !== undefined);
  const draft = s.draft;
  const slot: Slot | undefined = r.slot === 'any' ? 'afternoon' : r.slot ?? undefined;
  const when = { ...(r.date ? { date: r.date } : {}), ...(slot ? { slot } : {}) };
  const gaveTime = !!(r.date || slot);

  // Address details, whenever they arrive
  if ((gaveAddress || intent === 'address') && !f.allowed.includes('address')) return handover(s, 'Address changes are not enabled for this brand');
  if (gaveAddress && intent !== 'return' && intent !== 'not_ordered') {
    if (gaveTime) s.wish = { ...s.wish, ...when };
    const base = draft?.action === 'address' ? draft : { action: 'address' as const };
    s.draft = { ...base, ...(a.line1 ? { line1: a.line1 } : {}), ...(a.landmark !== undefined ? { landmark: a.landmark } : {}), ...(a.pincode ? { pincode: a.pincode } : {}) };
    if (a.pincode && f.pincodeOk === false) {
      delete s.draft.pincode;
      return ask(s, 'pincode', { key: 'pin_unserviceable', pincode: a.pincode });
    }
    if (a.pincode && f.city === null) return handover(s, 'New pincode is in another region. Check the city with the customer');
    if (a.pincode && f.city) s.draft.city = f.city;
    if (a.badPincode) return ask(s, 'pincode', { key: 'bad_pincode', pincode: a.badPincode });
    return nextForAddress(s);
  }

  // We read the details back and are waiting for yes or no
  if (s.stage === 'confirm' && draft) {
    // Repeating "cancel it" counts as a yes, but only when our own word lists agree. "No, don't cancel it" never does.
    const insists = !!r.sure && ((draft.action === 'rto' && (intent === 'return' || intent === 'not_ordered')) || (draft.action === 'prepaid' && intent === 'prepaid'));
    // "Yes, send it" is a yes to a booking or a link. For a return it could mean the opposite.
    const agrees = intent === 'yes' || insists || (intent === 'wants_it' && !!r.saysYes && draft.action !== 'rto') || (draft.action === 'address' && intent === 'address_ok');
    const changed = draft.action === 'reattempt' && ((r.date && r.date !== draft.date) || (r.slot && r.slot !== 'any' && slot !== draft.slot));
    if (agrees && !changed) {
      if (r.asksPromise) return { state: s, say: [lastQuestion(s)] }; // decide() puts our "no" first, and then they can choose
      // A return cannot be undone, so an unclear yes is asked again.
      if (draft.action === 'rto' && r.sure === false) return repeat(s, 'not_understood', true);
      if (gaveTime && draft.action !== 'reattempt') s.wish = { ...s.wish, ...when };
      return write(s, draft);
    }
    if (intent === 'no' && !gaveTime) {
      if (draft.action === 'reattempt') return ask({ ...s, draft: { action: 'reattempt' } }, 'day', { key: 'ask_day' });
      if (draft.action === 'address') return ask({ ...s, draft: { action: 'address' } }, 'line1', { key: 'ask_line1' });
      if (draft.action === 'rto') return ask({ ...s, draft: { action: 'reattempt' } }, 'day', { key: 'ask_day' });
      return ask({ ...s, draft: null }, 'choice', { key: 'ask_choice' });
    }
  }

  // "Not tomorrow evening": they took back the day we had, so we ask for another.
  if (intent === 'reschedule' && !gaveTime && draft?.action === 'reattempt' && draft.date) return ask({ ...s, draft: { action: 'reattempt' }, wish: null }, 'day', { key: 'ask_day' });

  switch (intent) {
    case 'address_ok': // the courier's mistake, not the customer's, so go straight to a new visit
      if (draft?.action === 'address') s.draft = null;
      return nextForReattempt(s, when);
    case 'return':
    case 'not_ordered':
      if (!f.allowed.includes('rto')) return handover(s, 'Return needs approval for this brand');
      s.draft = { action: 'rto', reason: intent === 'return' ? 'Customer refused the parcel' : 'Customer says they did not order it' };
      return confirm(s, { key: intent === 'return' ? 'confirm_rto' : 'confirm_not_ordered' });
    case 'prepaid':
      if (s.done.includes('prepaid')) return nextForReattempt(s, when);
      if (!f.allowed.includes('prepaid')) return handover(s, 'Online payment is not enabled for this brand');
      if (gaveTime) s.wish = { ...s.wish, ...when };
      s.draft = { action: 'prepaid' };
      return confirm(s, { key: 'confirm_prepaid' });
    case 'address':
      return ask({ ...s, draft: { action: 'address' }, stage: 'open' }, 'line1', { key: 'ask_line1' });
    case 'promise':
      return repeat(s, 'no_promise');
    case 'off_topic':
      return repeat(s, 'redirect');
    case 'question': {
      const d = repeat(s, 'order_info');
      d.say.splice(1, 0, { key: 'where_now' });
      return d;
    }
  }

  const positive = intent === 'yes' || intent === 'wants_it';
  if (gaveTime || intent === 'reschedule' || positive) {
    // The courier could not find the address, so a new slot alone would fail again. Ask once; accept the slot if they insist.
    if (f.reason === 'ADDRESS_ISSUE' && !s.done.includes('address') && draft?.action !== 'reattempt' && !s.wish) {
      if (!f.allowed.includes('address')) return handover(s, 'Address changes are not enabled for this brand');
      s.wish = when;
      return ask({ ...s, draft: { action: 'address' } }, 'line1', { key: 'open_address' });
    }
    if (f.reason === 'COD_NOT_READY' && s.ask === 'opening' && intent === 'yes' && !gaveTime && f.allowed.includes('prepaid')) {
      s.draft = { action: 'prepaid' };
      return confirm(s, { key: 'confirm_prepaid' });
    }
    if (s.ask === 'choice' && intent === 'yes' && !gaveTime) return repeat(s, 'not_understood', true);
    return nextForReattempt(s, when);
  }
  if (intent === 'no') {
    if (s.stage === 'done') return handover(s, 'Fix saved, but no delivery slot chosen');
    if (s.ask === 'opening' && f.reason === 'COD_NOT_READY') return ask({ ...s, draft: { action: 'reattempt' } }, 'day', { key: 'ask_day' });
    if (s.ask === 'opening' && f.reason !== 'ADDRESS_ISSUE' && f.reason !== 'FUTURE_DELIVERY_REQUESTED') {
      s.draft = { action: 'rto', reason: 'Customer refused the parcel' };
      return confirm(s, { key: 'confirm_rto' });
    }
  }
  return repeat(s, 'not_understood', true);
}

function nextForReattempt(s: State, when: { date?: string; slot?: Slot }): Decision {
  const old = s.draft?.action === 'reattempt' ? s.draft : {};
  const d = { action: 'reattempt' as const, ...s.wish, ...old, ...when };
  s.draft = d;
  s.wish = null;
  if (!d.date) return ask(s, 'day', { key: 'ask_day' });
  // Check the day before asking for a time, so nobody picks a time for a Sunday.
  const check = checkSlot(d.date, d.slot ?? 'evening');
  if (!check.ok) {
    s.draft = { action: 'reattempt', ...check.suggest };
    return confirm(s, { key: check.why, day: check.suggest.date, slot: check.suggest.slot });
  }
  if (!d.slot) return ask(s, 'slot', { key: 'ask_slot', day: d.date });
  return confirm(s, { key: 'confirm_reattempt', day: d.date, slot: d.slot });
}

function nextForAddress(s: State): Decision {
  const d = s.draft as Extract<Draft, { action: 'address' }>;
  if (!d.line1) return ask(s, 'line1', { key: 'ask_line1' });
  if (d.landmark === undefined) return ask(s, 'landmark', { key: 'ask_landmark' });
  if (!d.pincode) return ask(s, 'pincode', { key: 'ask_pincode' });
  return confirm(s, { key: 'confirm_address' });
}

function write(s: State, draft: Draft): Decision {
  const { action, ...body } = draft;
  return { state: s, say: [], write: { action, body } };
}

/** Called only after the TMS has confirmed the write. */
export function afterWrite(prev: State, action: Action): Decision {
  const s: State = { ...structuredClone(prev), done: [...prev.done.filter((x) => x !== action), action], stage: 'done', ask: null, draft: null, misses: 0 };
  if (action === 'opt_out') return { state: { ...s, stage: 'stopped' }, say: [] };
  if (action === 'reattempt') {
    const d = prev.draft as Extract<Draft, { action: 'reattempt' }>;
    return { state: s, say: [{ key: 'done_reattempt', day: d.date, slot: d.slot }] };
  }
  if (action === 'rto') return { state: s, say: [{ key: 'done_rto' }] };
  // The TMS does not book a visit when an address or payment mode changes, so we ask for one.
  const saved: Say = { key: action === 'address' ? 'done_address' : 'done_prepaid' };
  const next = s.wish?.date || s.wish?.slot ? nextForReattempt(s, {}) : ask(s, 'day', { key: 'followup_day' });
  if (next.state.stage === 'open') next.state.stage = 'done';
  return { state: next.state, say: [saved, ...next.say] };
}

const confirm = (s: State, say: Say): Decision => ({ state: { ...s, stage: 'confirm', ask: 'confirm' }, say: [say] });
const ask = (s: State, what: Ask, say: Say): Decision => ({ state: { ...s, stage: s.done.length ? 'done' : 'open', ask: what }, say: [say] });
export const handover = (s: State, why: string): Decision => ({ state: { ...s, stage: 'ops', ask: null, draft: null }, say: [{ key: 'ops_handover' }], handover: why });

/** Says something, then asks our last question again. */
function repeat(s: State, key: ReplyKey, isMiss = false): Decision {
  if (isMiss) s.misses++;
  if (key === 'no_promise') return ask({ ...s, draft: null }, 'choice', { key });
  const again = lastQuestion(s);
  if (again.key === 'ask_choice') s.ask = 'choice';
  if (s.stage === 'closed') s.stage = 'open';
  return { state: s, say: [{ key }, again] };
}
const lastQuestion = (s: State): Say =>
    s.stage === 'confirm' && s.draft ? confirmAgain(s.draft)
    : s.ask === 'slot' && s.draft?.action === 'reattempt' ? { key: 'ask_slot', day: s.draft.date }
    : s.ask === 'day' ? { key: s.done.length ? 'followup_day' : 'ask_day' }
    : s.ask === 'line1' ? { key: 'ask_line1' }
    : s.ask === 'landmark' ? { key: 'ask_landmark' }
    : s.ask === 'pincode' ? { key: 'ask_pincode' }
    : { key: 'ask_choice' };
/** What we are waiting to hear, for a call that picks up where the chat stopped. */
export const questionNow = (s: State, reason: string): Say[] =>
  s.ask === null ? [{ key: 'all_set' }] : [s.ask === 'opening' ? { key: openingFor(reason) } : lastQuestion(s)];
function confirmAgain(d: Draft): Say {
  if (d.action === 'reattempt') return { key: 'confirm_reattempt', day: d.date, slot: d.slot };
  if (d.action === 'address') return { key: 'confirm_address' };
  return { key: d.action === 'prepaid' ? 'confirm_prepaid' : 'confirm_rto' };
}

export const openingFor = (reason: string): ReplyKey => {
  const map: Record<string, ReplyKey> = {
    CUSTOMER_NOT_REACHABLE: 'open_unreachable', ADDRESS_ISSUE: 'open_address', COD_NOT_READY: 'open_cod',
    CUSTOMER_REFUSED: 'open_refused', FUTURE_DELIVERY_REQUESTED: 'open_future',
  };
  return map[reason] ?? 'open_unreachable';
};
