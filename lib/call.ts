import { addMessage, handleCustomer, shipmentOf, speak } from './agent.ts';
import type { Lang } from './clock.ts';
import { one, q } from './db.ts';
import { questionNow, type State } from './decide.ts';
import { hear, say } from './voice.ts';
import { logEvent } from './writes.ts';

/**
 * The outbound call. It rings in the customer's browser, because the pilot has no phone line.
 * Everything after the voice is the normal chat: same rulebook, same yes before saving, same save-once writes.
 */
export const RING_SECONDS = 45;
export interface Spoken { text: string; audio: string | null; over: boolean; heard?: string }

export async function ring(id: string, why: string) {
  const c = await one(
    `update conversations set call = 'ringing', call_at = now() where id = $1 and control = 'bot' and stage not in ('stopped', 'closed') and call is distinct from 'answered' returning tenant_id, awb`, [id]);
  if (c) await logEvent(c.tenant_id, c.awb, 'call', `Calling the customer. ${why}`);
  return !!c;
}

export async function answer(id: string): Promise<Spoken | null> {
  const c = await one(`update conversations set call = 'answered', call_at = now() where id = $1 and call = 'ringing' returning *`, [id]);
  if (!c) return null;
  await logEvent(c.tenant_id, c.awb, 'call', 'Customer picked up');
  const s = (await shipmentOf(c.tenant_id, c.awb))!;
  const text = speak(s, c.language, c.state, [{ key: 'call_hello' }, ...questionNow(c.state as State, s.reason_code)]);
  await addMessage(id, 'bot', text);
  return speakUp(id, text);
}

/** Hanging up a ringing phone counts as missed. */
export async function hangUp(id: string) {
  const c = await one(`update conversations set call = case when call = 'ringing' then 'missed' else 'ended' end where id = $1 and call in ('ringing', 'answered') returning tenant_id, awb, call`, [id]);
  if (c) await logEvent(c.tenant_id, c.awb, 'call', c.call === 'missed' ? 'Call not answered' : 'Call ended');
}

/** One spoken turn: hear it, let the normal agent handle it, say the reply. */
export async function takeTurn(id: string, audio: Blob, seconds: number): Promise<Spoken | null> {
  const c = await one(`select * from conversations where id = $1 and call = 'answered'`, [id]);
  if (!c) return null;
  const heard = await hear(audio, seconds, id);
  if (!heard) { // silence or a bad line is not the customer's mistake, so it does not count as a miss
    const s = (await shipmentOf(c.tenant_id, c.awb))!;
    return { ...(await speakUp(id, speak(s, c.language, c.state, [{ key: 'not_heard' }]))), heard: '' };
  }
  await logEvent(c.tenant_id, c.awb, 'call', 'Customer spoke on the call');
  const replies = (await handleCustomer(id, heard)) ?? [];
  return { ...(await speakUp(id, replies.join(' '))), heard };
}

async function speakUp(id: string, text: string): Promise<Spoken> {
  const c = (await one('select tenant_id, awb, language, state, stage, control from conversations where id = $1', [id]))!;
  const audio = text ? await say(text, c.language as Lang, id) : null;
  // Nothing left to ask, or a person has it now: say the last line and hang up.
  const over = !text || c.control === 'human' || (c.state as State).ask === null;
  if (over) await hangUp(id);
  return { text, audio: audio && audio.toString('base64'), over };
}

/** Phones that rang out. Run before the hand-over check. */
export async function endRinging() {
  const gone = await q(`update conversations set call = 'missed' where call = 'ringing' and call_at < now() - $1 * interval '1 second' returning tenant_id, awb`, [RING_SECONDS]);
  for (const c of gone) await logEvent(c.tenant_id, c.awb, 'call', 'Call not answered');
}
