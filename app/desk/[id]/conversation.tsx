'use client';
import { useCallback, useEffect, useState } from 'react';
import { Messages, Timeline, type Detail } from '../../thread';

type Names = Record<string, string>;
const dates = () => [0, 1, 2, 3].map((n) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5)).filter((d) => d.getUTCDay() !== 0)
  .map((d) => [d.toISOString().slice(0, 10), d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })]);

export function Conversation({ id, labels }: { id: string; labels: { statuses: Names; reasons: Names; languages: Names; sources: Names } }) {
  const [c, setC] = useState<Detail | null>(null), [reveal, setReveal] = useState(false), [text, setText] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), [missing, setMissing] = useState(false), [down, setDown] = useState(false), [asking, setAsking] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch(`/api/desk/${id}${reveal ? '?reveal=1' : ''}`).catch(() => null);
    if (res?.status === 401) location.href = '/login';
    else if (res?.status === 404) setMissing(true);
    else if (res?.ok) { setC(await res.json()); setDown(false); }
    else setDown(true);
  }, [id, reveal]);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 3000); return () => clearInterval(t); }, [load]);

  async function act(type: string, more: object = {}) {
    setBusy(type); setError('');
    const res = await fetch(`/api/desk/${id}`, { method: 'POST', body: JSON.stringify({ type, ...more }) }).catch(() => null);
    if (!res?.ok) setError((await res?.json().catch(() => null))?.error ?? 'That did not go through. Please try again.');
    await load(); setBusy('');
    return !!res?.ok;
  }
  if (missing) return <p>This conversation does not exist. <a href="/desk">Back to the desk</a></p>;
  if (!c) return down ? <p role="alert">This conversation could not be loaded. We keep trying. <button className="btn quiet slim" onClick={load}>Try now</button></p> : <p className="muted">Loading conversation</p>;
  const s = c.shipment, mine = c.control === 'human', settled = !!s.next || s.tms === 'RTO_CONFIRMED';
  return (
    <>
      <div className="head"><div className="gap" style={{ gap: 8 }}><a href="/desk" className="small muted">Back to the desk</a><h1>{s.name}</h1><div className="row"><span className={`pill ${c.status}`}>{labels.statuses[c.status]}</span><span className="muted">{labels.reasons[s.reason]}, {labels.languages[c.language]}, {labels.sources[c.source].toLowerCase()}</span></div></div>
        {mine ? <button className="btn quiet" disabled={!!busy} onClick={() => act('handback')}>Hand back to the bot</button> : <button className="btn go" disabled={!!busy || c.stage === 'stopped'} onClick={() => act('takeover')}>Take over</button>}</div>
      {c.humanReason && !mine && c.status === 'needs_human' && <p className="why">{c.humanReason}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="split">
        <section className="card chat flip" aria-label="Chat"><Messages list={c.messages} />
          {mine ? <form className="send" onSubmit={async (e) => { e.preventDefault(); if (await act('send', { text })) setText(''); }}><label className="sr" htmlFor="m">Reply to the customer</label><input id="m" value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply to the customer" autoComplete="off" maxLength={1000} /><button className="btn go" disabled={!!busy || !text.trim()}>Send</button></form>
            : <p className="send muted small">{c.stage === 'stopped' ? 'This customer said STOP. Nobody can message them again.' : 'The bot is answering. Take over to reply yourself.'}</p>}
        </section>
        <div className="stack">
          {mine && c.stage !== 'stopped' && <section className="card pad gap"><h2>Settle it</h2>
            {settled ? <p className="muted small">This parcel already has {s.next ? 'a booking' : 'a return'}. A second one would confuse the courier, so changes go through the TMS team.</p> : <>
              <form className="gap" onSubmit={(e) => { e.preventDefault(); act('book', Object.fromEntries(new FormData(e.currentTarget))); }}><div className="row"><label className="field">Day<select name="date">{dates().map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label><label className="field">Time<select name="slot" defaultValue="evening"><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="evening">Evening</option></select></label></div><button className="btn" disabled={!!busy}>{busy === 'book' ? 'Saving in the TMS' : 'Book this delivery'}</button></form>
              <details><summary>Correct the address</summary><form className="gap" onSubmit={(e) => { e.preventDefault(); act('address', Object.fromEntries(new FormData(e.currentTarget))); }}>
                <label className="field">House and street<input name="line1" required maxLength={200} autoComplete="off" /></label><label className="field">Landmark<input name="landmark" maxLength={200} autoComplete="off" /></label>
                <div className="row"><label className="field">City<input name="city" required defaultValue={s.city} maxLength={60} autoComplete="off" /></label><label className="field">Pincode<input name="pincode" required inputMode="numeric" pattern="[1-9][0-9]{5}" title="6 digits" maxLength={6} autoComplete="off" /></label></div>
                <button className="btn" disabled={!!busy}>{busy === 'address' ? 'Saving in the TMS' : 'Save this address'}</button></form></details>
              {s.payment === 'COD' && <button className="btn quiet" disabled={!!busy} onClick={() => act('prepaid')}>{busy === 'prepaid' ? 'Saving in the TMS' : 'Send an online payment link'}</button>}
              {asking ? <div className="gap" role="group" aria-label="Confirm the return"><p>Return this parcel to {s.brand}? This cannot be undone.</p><div className="row"><button className="btn danger" disabled={!!busy} onClick={async () => { await act('return'); setAsking(false); }}>{busy === 'return' ? 'Saving in the TMS' : 'Yes, return it'}</button><button className="btn quiet" autoFocus disabled={!!busy} onClick={() => setAsking(false)}>Keep it</button></div></div>
                : <button className="btn danger" disabled={!!busy} onClick={() => setAsking(true)}>Return to the brand</button>}</>}
          </section>}
          <section className="card pad gap"><div className="head"><h2>Shipment</h2>{!reveal && <button className="btn quiet slim" onClick={() => setReveal(true)}>Show phone and address</button>}</div>
            <dl className="facts"><dt>AWB</dt><dd className="mono">{s.awb}</dd><dt>Order</dt><dd>{s.items}, {s.brand}</dd><dt>Amount</dt><dd>Rs {s.amount}, {s.payment.replaceAll('_', ' ').toLowerCase()}</dd><dt>Courier note</dt><dd>{s.remark}</dd><dt>Next attempt</dt><dd>{s.next ? `${s.next.date}, ${s.next.slot}` : 'None'}</dd><dt>Phone</dt><dd>{s.phone}</dd><dt>Address</dt><dd>{s.address}</dd></dl></section>
          <section className="card pad gap"><h2>Timeline</h2><Timeline events={c.events} /></section>
        </div>
      </div>
    </>
  );
}
