'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Detail } from '../thread';

type Phase = 'ringing' | 'connecting' | 'speaking' | 'listening' | 'thinking' | 'dropped';
const LABEL: Record<Phase, string> = { ringing: 'Incoming call', connecting: 'Connecting', speaking: 'Assistant is speaking', listening: 'Listening, speak now', thinking: 'One moment', dropped: 'Call dropped' };
const QUIET_MS = 1300, LONGEST_MS = 25_000, WAIT_MS = 12_000, LOUD = 0.015;

/** The speech service takes WAV, and browsers record in other formats. So: decode, resample to 16 kHz mono, write a WAV. */
async function toWav(recording: Blob, ctx: AudioContext) {
  const decoded = await ctx.decodeAudioData(await recording.arrayBuffer());
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16_000), 16_000), src = off.createBufferSource();
  src.buffer = decoded; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const put = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16_000, true); v.setUint32(28, 32_000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Blob([v], { type: 'audio/wav' });
}

/** The customer's phone. Rings, talks, listens, and hangs up. `onChat` keeps the written thread beside it up to date. */
export function Call({ chat, onChat }: { chat: Detail; onChat: (d: Detail) => void }) {
  const [phase, setPhase] = useState<Phase>('ringing'), [caption, setCaption] = useState(''), [level, setLevel] = useState(0), [note, setNote] = useState('');
  const ctx = useRef<AudioContext>(null), mic = useRef<MediaStream>(null), stopNow = useRef<() => void>(() => {}), live = useRef(true);
  const url = `/api/try/${chat.id}/call`;

  const post = useCallback(async (body: BodyInit, headers: HeadersInit = { 'content-type': 'application/json' }) => {
    const res = await fetch(url, { method: 'POST', body, headers }).catch(() => null), data = await res?.json().catch(() => null);
    if (!res?.ok) { if (live.current) setNote(data?.error ?? 'The line dropped. You can carry on in writing.'); return null; }
    return data as { spoken: { text: string; audio: string | null; over: boolean; heard?: string } | null; chat: Detail };
  }, [url]);

  const close = useCallback(() => { live.current = false; stopNow.current(); mic.current?.getTracks().forEach((t) => t.stop()); mic.current = null; ctx.current?.close().catch(() => {}); ctx.current = null; }, []);
  useEffect(() => { live.current = true; return close; }, [close]);
  const hangUp = useCallback(async () => { close(); const r = await post('{"do":"hangup"}'); if (r) onChat(r.chat); }, [close, post, onChat]);

  // A soft two-tone ring. The visitor has already clicked on the page, so the browser allows sound.
  useEffect(() => {
    if (phase !== 'ringing') return;
    const ac = new AudioContext();
    const beep = () => [0, 0.4].forEach((d) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 440; g.gain.setValueAtTime(0.05, ac.currentTime + d); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d + 0.3); o.connect(g).connect(ac.destination); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.3); });
    beep();
    const t = setInterval(beep, 2200);
    return () => { clearInterval(t); ac.close().catch(() => {}); };
  }, [phase]);

  const play = (base64: string | null) => new Promise<void>((done) => {
    if (!base64) return done();
    const a = new Audio(`data:audio/mpeg;base64,${base64}`);
    stopNow.current = () => { a.pause(); done(); };
    a.onended = a.onerror = () => done();
    a.play().catch(() => done());
  });

  /** Records until the customer has spoken and then paused. Null means nobody spoke. */
  const record = () => new Promise<Blob | null>((done) => {
    const rec = new MediaRecorder(mic.current!), parts: Blob[] = [], an = ctx.current!.createAnalyser(), src = ctx.current!.createMediaStreamSource(mic.current!), wave = new Float32Array(2048);
    src.connect(an); an.fftSize = 2048;
    const began = Date.now();
    let spoke = 0, last = 0;
    const stop = () => { if (rec.state !== 'inactive') rec.stop(); };
    const t = setInterval(() => {
      an.getFloatTimeDomainData(wave);
      const loud = Math.sqrt(wave.reduce((a, x) => a + x * x, 0) / wave.length), now = Date.now();
      setLevel(Math.min(1, loud * 9));
      if (loud > LOUD) { spoke ||= now; last = now; }
      if ((spoke && now - last > QUIET_MS) || now - began > LONGEST_MS || (!spoke && now - began > WAIT_MS)) stop();
    }, 60);
    stopNow.current = stop;
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = () => { clearInterval(t); src.disconnect(); setLevel(0); done(spoke ? new Blob(parts, { type: rec.mimeType }) : null); };
    rec.start();
  });

  async function pickUp() {
    setPhase('connecting'); setNote('');
    ctx.current = new AudioContext();
    mic.current = await navigator.mediaDevices?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null) ?? null;
    let r = await post('{"do":"answer"}'), silent = 0;
    while (r?.spoken && live.current) {
      onChat({ ...r.chat, call: 'answered' }); // keep the phone on screen until the last sentence is spoken
      setCaption(r.spoken.text); setPhase('speaking');
      await play(r.spoken.audio);
      if (r.spoken.over || !live.current) { if (!r.spoken.audio) await new Promise((ok) => setTimeout(ok, 2500)); break; }
      if (!mic.current) { setNote('We cannot use your microphone. Hang up and answer in writing.'); return; }
      setPhase('listening');
      const said = await record();
      if (!live.current) return;
      if (!said && ++silent > 1) break; // two long silences: the customer has gone
      setPhase('thinking');
      const wav: Blob = said ? await toWav(said, ctx.current!).catch(() => said) : new Blob([new Uint8Array(44)], { type: 'audio/wav' });
      r = await post(wav, { 'content-type': 'audio/wav' });
      if (r?.spoken?.heard) silent = 0;
    }
    if (!live.current) return;
    if (r) await hangUp(); else setPhase('dropped'); // the reason stays on screen until they hang up
  }

  return (
    <div className="tray phone" role="dialog" aria-label="Phone call">
      <div className="card pad gap">
        <div className="orb" data-phase={phase} style={{ '--level': level } as React.CSSProperties} aria-hidden />
        <div><h2>Dellivery</h2><p className="muted" role="status">{LABEL[phase]}</p></div>
        {caption && <p className="caption" aria-live="polite">{caption}</p>}
        {note && <p className="error" role="alert">{note}</p>}
        <div className="row" style={{ justifyContent: 'center' }}>
          {phase === 'ringing' ? <><button className="btn danger" onClick={hangUp}>Decline</button><button className="btn go" onClick={pickUp} autoFocus>Answer</button></>
            : <>{phase === 'listening' && <button className="btn quiet" onClick={() => stopNow.current()}>I have finished</button>}<button className="btn danger" onClick={hangUp}>Hang up</button></>}
        </div>
        {phase === 'ringing' && <p className="small muted">This is an automated voice. When you answer, what you say is sent to Gnani, our speech service, to be written down.</p>}
      </div>
    </div>
  );
}
