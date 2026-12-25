'use client';
import { useState } from 'react';

export interface Script { lang: string; name: string; lines: [who: 'bot' | 'customer', text: string][] }

// The chat plays by CSS delays alone. Changing the language remounts it, which plays it again.
export function Demo({ scripts, when }: { scripts: Script[]; when: string }) {
  const [at, setAt] = useState(0), s = scripts[at];
  return (
    <section className="demo" aria-label="Example chat">
      <div key={s.lang} lang={s.lang}>
        <div className="slip" lang="en"><div><b>Cotton kurta for Asha</b><p className="small muted">Attempt 1, nobody reachable</p></div>
          <div className="state" style={{ '--end': `${s.lines.length * 0.75}s` } as React.CSSProperties}><span className="pill opted_out" aria-hidden>Delivery failed</span><span className="pill fixed">Booked, {when}</span></div></div>
        <div className="talk">{s.lines.map(([who, text], n) => <p key={n} className={`msg ${who}`} style={{ '--n': n } as React.CSSProperties}><span className="sr" lang="en">{who === 'bot' ? 'Assistant' : 'Customer'}: </span>{text}</p>)}</div>
      </div>
      <div className="langs" role="group" aria-label="Chat language">{scripts.map((x, i) => <button key={x.lang} lang={x.lang} aria-pressed={i === at} onClick={() => setAt(i)}>{x.name}</button>)}</div>
    </section>
  );
}
