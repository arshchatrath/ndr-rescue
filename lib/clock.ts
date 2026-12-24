export type Slot = 'morning' | 'afternoon' | 'evening';
export type Lang = 'en' | 'hi' | 'hinglish' | 'ta';

// Tests replace this so that "tomorrow" is always the same day.
export const clock = { now: () => new Date() };

const DAY = 864e5;
const IST = 5.5 * 36e5;
// A slot can be booked for today only before this hour, India time.
const SLOT_CUTOFF: Record<Slot, number> = { morning: 8, afternoon: 12, evening: 16 };
export const SLOTS = Object.keys(SLOT_CUTOFF) as Slot[];
const MAX_DAYS_AHEAD = 3;

export const istToday = () => new Date(clock.now().getTime() + IST).toISOString().slice(0, 10);
const istHour = () => new Date(clock.now().getTime() + IST).getUTCHours();
export const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
export const weekday = (date: string) => new Date(date).getUTCDay();
export const daysAhead = (date: string) => Math.round((Date.parse(date) - Date.parse(istToday())) / DAY);
export const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export type SlotCheck = { ok: true } | { ok: false; why: 'sunday' | 'past' | 'too_far'; suggest: { date: string; slot: Slot } };

/** Client rule: today to 3 days ahead, no Sundays. A bad slot always comes back with the nearest good one. */
export function checkSlot(date: string, slot: Slot): SlotCheck {
  const ahead = daysAhead(date);
  if (ahead < 0 || (ahead === 0 && istHour() >= SLOT_CUTOFF[slot])) return { ok: false, why: 'past', suggest: nearest(1, 1, slot) };
  if (ahead > MAX_DAYS_AHEAD) return { ok: false, why: 'too_far', suggest: nearest(MAX_DAYS_AHEAD, -1, slot) };
  if (weekday(date) === 0) return { ok: false, why: 'sunday', suggest: ahead < MAX_DAYS_AHEAD ? nearest(ahead + 1, 1, slot) : nearest(ahead - 1, -1, slot) };
  return { ok: true };
}

function nearest(ahead: number, step: 1 | -1, slot: Slot) {
  let date = addDays(istToday(), ahead);
  if (weekday(date) === 0) date = addDays(date, step);
  return { date, slot };
}

const LOCALE: Record<Lang, string> = { en: 'en-IN', hinglish: 'en-IN', hi: 'hi-IN', ta: 'ta-IN' };
export const formatDay = (date: string, lang: Lang) =>
  new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date));
