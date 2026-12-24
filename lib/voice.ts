import type { Lang } from './clock.ts';
import { q } from './db.ts';

// Gnani speech. Their servers see the audio and the spoken sentence, so nothing is sent until the customer picks up a call.
const BASE = process.env.GNANI_URL ?? 'https://api.vachana.ai';
const CODE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', hinglish: 'hi-IN', ta: 'ta-IN' };
const USD_PER_CHAR = 18 / 10_000 / 90, USD_PER_SECOND = 20 / 3600 / 90; // Rs 18 per 10,000 characters, Rs 20 per hour
export const voiceOn = () => !!process.env.GNANI_API_KEY;

/** Their free plan allows one call a second and sometimes answers 500, so we wait a moment and try again. */
async function gnani(path: string, init: () => RequestInit) {
  let last = '';
  for (let i = 0, until = Date.now() + 25_000; Date.now() < until && i < 8; i++) {
    if (i) await new Promise((r) => setTimeout(r, 350 + 300 * i + Math.random() * 200));
    const { headers, ...rest } = init();
    const res = await fetch(BASE + path, { ...rest, method: 'POST', headers: { ...headers, 'X-API-Key-ID': process.env.GNANI_API_KEY! }, signal: AbortSignal.timeout(12_000) }).catch(() => null);
    if (res?.ok) return res;
    last = String(res?.status ?? 'no answer');
    if (res && res.status !== 429 && res.status < 500) break;
  }
  console.error('voice_failed', path, last);
  return null;
}
const log = (conversationId: string | null, model: string, usd: number, started: number, ok: boolean) =>
  q('insert into ai_calls (conversation_id, model, cost_usd, ms, ok) values ($1, $2, $3, $4, $5)', [conversationId, model, usd, Date.now() - started, ok]);

/** What is easy to read is not always easy to hear: say each digit of a pincode, and "rupees" for Rs. */
export const forSpeech = (text: string, lang: Lang) => text
  .replace(/(?<!\d)([1-9]\d{5})(?!\d)/g, (n) => [...n].join(' '))
  .replace(/(?:Rs\s?|₹)(\d+)/g, (_, n) => `${n} ${{ en: 'rupees', hinglish: 'rupaye', hi: 'रुपये', ta: 'ரூபாய்' }[lang]}`);

/** Text to MP3. Returns null when the service is down, and the chat carries on in writing. */
export async function say(text: string, lang: Lang, conversationId: string | null = null, voice = 'Kalpana'): Promise<Buffer | null> {
  const started = Date.now(), spoken = forSpeech(text, lang);
  const res = await gnani('/api/v1/tts/inference', () => ({
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: spoken, voice, model: 'timbre-v3.0', language: CODE[lang], audio_config: { sample_rate: 24000, container: 'mp3' } }),
  }));
  await log(conversationId, 'gnani/timbre-v3.0', res ? spoken.length * USD_PER_CHAR : 0, started, !!res);
  return res && Buffer.from(await res.arrayBuffer());
}

/** Speech to text. The language is detected from what was said, so a customer can switch mid-call. */
export async function hear(audio: Blob, seconds: number, conversationId: string | null = null): Promise<string | null> {
  const started = Date.now();
  const res = await gnani('/stt/v3', () => {
    const body = new FormData();
    body.append('audio_file', audio, `speech.${audio.type.includes('mpeg') ? 'mp3' : 'wav'}`);
    body.append('model', 'prisma-v3.0');
    body.append('language_code', 'en-IN,hi-IN,ta-IN');
    body.append('format', process.env.STT_FORMAT ?? 'transcribe');
    return { body };
  });
  await log(conversationId, 'gnani/prisma-v3.0', res ? seconds * USD_PER_SECOND : 0, started, !!res);
  return res && String((await res.json()).transcript ?? '').trim();
}
