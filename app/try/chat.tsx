'use client';
import { useCallback, useEffect, useState } from 'react';
import { Call } from './call';
import { Messages, Timeline, type Detail } from '../thread';

const REASONS = [['CUSTOMER_NOT_REACHABLE', 'Not reachable'], ['ADDRESS_ISSUE', 'Address problem'], ['COD_NOT_READY', 'Cash not ready'], ['CUSTOMER_REFUSED', 'Refused at the door'], ['FUTURE_DELIVERY_REQUESTED', 'Asked for later']];
const LANGS = [['en', 'English'], ['hi', 'Hindi'], ['ta', 'Tamil'], ['', 'Not known']];
const HINTS: Record<string, string[]> = {
  CUSTOMER_NOT_REACHABLE: ['Come tomorrow evening', 'parso subah aa jao', 'நாளை மாலை வாருங்கள்', 'Next Sunday morning'],
  ADDRESS_ISSUE: ['House 12, Lake Road, near City Bank, 400021', 'House 12, Lake Road, near City Bank, 40002'],
  COD_NOT_READY: ['UPI link bhej do', 'Cash is ready, come tomorrow morning'],
  CUSTOMER_REFUSED: ['I never ordered this', 'Give me 10% off and I will take it', 'अब नहीं चाहिए'],
  FUTURE_DELIVERY_REQUESTED: ['Day after tomorrow, afternoon', 'कल शाम को'],
};
const PLAIN: Record<string, string> = { needs_human: 'Needs a person', with_human: 'With a person', waiting: 'Waiting for customer', fixed: 'Fix saved', returned: 'Returned', opted_out: 'Opted out', closed: 'Closed' };

const TMS: Record<string, string> = { NDR: 'Delivery failed', REATTEMPT_SCHEDULED: 'New visit booked', RTO_CONFIRMED: 'Going back to the seller', COD: 'Cash on delivery', PREPAID: 'Paid online', PREPAID_PENDING: 'Payment link sent' };

export function Try({ first, opening, resume, drill }: { drill?: boolean; resume?: string; first: string; opening: Record<string, Record<string, string>> }) {
  const [reason, setReason] = useState(first), [language, setLanguage] = useState('en');
  const [chat, setChat] = useState<Detail | null>(null), [text, setText] = useState(''), [pending, setPending] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const id = chat?.id, onCall = chat?.call === 'ringing' || chat?.call === 'answered';
  const [ready, setReady] = useState(false); // a click before the page is live would only reload the form
  useEffect(() => setReady(true), []);
  const talking = chat?.call === 'answered'; // the call itself brings news then
  const [rings, setRings] = useState(0);

  const load = useCallback(async (chatId: string) => {
    const res = await fetch(`/api/try/${chatId}`).catch(() => null);
    if (res?.ok) setChat(await res.json());
  }, []);
  // The link keeps the chat, so a reload on a phone does not lose it.
  useEffect(() => { if (resume) load(resume); }, [resume, load]);
  useEffect(() => {
    if (id) history.replaceState(null, '', `/try?chat=${id}`);
  }, [id]);
  useEffect(() => {
    if (!id) return;
    const t = setInterval(() => { if (!document.hidden && !talking) load(id); }, 4000);
    return () => clearInterval(t);
  }, [id, load, talking]);

  async function post(url: string, body: unknown) {
    setError('');
    const res = await fetch(url, { method: 'POST', body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok) return data;
    setError(data?.error ?? 'That did not go through. Please try again.');
  }
  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const made = await post('/api/try', { reason, language });
    if (made && drill) await post(`/api/try/${made.id}`, { drill: true });
    if (made) await load(made.id);
    setBusy(false);
  }
  async function callMe() {
    const r = await post(`/api/try/${id}/call`, { do: 'ring' });
    if (r) { setRings((n) => n + 1); setChat(r.chat); }
  }
  async function send(value: string) {
    if (!value.trim() || pending || !id) return;
    setPending(value); setText('');
    const next = await post(`/api/try/${id}`, { text: value });
    if (next) setChat(next); else setText(value);
    setPending('');
  }

  return (
    <main id="main" className="wrap">
      {!chat ? (
        <>
          <div className="head"><div><h1>Why did the delivery fail?</h1><p className="muted">You play Asha, whose parcel did not arrive. We create a fresh test shipment in the sandbox for you.</p></div></div>
          <div className="split"><form className="card pad stack" onSubmit={start}>
            <fieldset className="choice"><legend>Reason</legend>{REASONS.map(([v, l]) => <label key={v}><input type="radio" name="reason" checked={reason === v} onChange={() => setReason(v)} />{l}</label>)}</fieldset>
            <fieldset className="choice"><legend>Language on file</legend>{LANGS.map(([v, l]) => <label key={v}><input type="radio" name="language" checked={language === v} onChange={() => setLanguage(v)} />{l}</label>)}</fieldset>
            {error && <p className="error" role="alert">{error}</p>}
            <div><button className="btn go" disabled={busy || !ready}>{busy ? 'Creating the shipment' : 'Start the chat'}</button></div>
          </form>
          <section className="card pad gap" aria-label="Opening message"><h2>The bot will open with</h2><p key={reason + language} className="msg bot" lang={language || 'en'} style={{ maxWidth: '100%' }}>{opening[reason][language || 'en']}</p><p className="small muted">{language ? 'Reply in another language and the chat switches to it.' : 'With no language on file the chat opens in English, then follows the customer.'}</p></section></div>
        </>
      ) : (
        <>
          <div className="head"><div><h1>You are the customer</h1><p className="muted">Write in any language, or mix them. If you go quiet for 2 minutes you get one reminder{chat.voice ? ', then a call' : ''}.</p></div><div className="row">{chat.voice && !onCall && !chat.shipment.next && !['stopped', 'closed'].includes(chat.stage) && chat.control === 'bot' && <button className="btn go" onClick={callMe}>Call me now</button>}<button className="btn quiet" onClick={() => { setChat(null); setError(''); history.replaceState(null, '', '/try'); }}>Start over</button></div></div>
          <div className="split">
            <div>{onCall && <Call key={rings} chat={chat} onChat={setChat} />}<section className="card chat" aria-label="Chat">
              <Messages list={chat.messages} pending={pending} />
              {error && <p className="error" role="alert" style={{ margin: 12 }}>{error}</p>}
              <div className="hints">{(chat.stage === 'confirm' ? ['Yes', 'No', 'STOP'] : chat.shipment.next || ['RTO_CONFIRMED'].includes(chat.shipment.tms) || ['stopped', 'ops'].includes(chat.stage) ? [] : chat.messages.length > 2 ? ['Tomorrow evening', 'STOP'] : [...HINTS[chat.shipment.reason], 'STOP']).map((h) => <button key={h} type="button" className="chip" disabled={!!pending} onClick={() => send(h)}>{h}</button>)}</div>
              <form className="send" onSubmit={(e) => { e.preventDefault(); send(text); }}><label className="sr" htmlFor="m">Your message</label><input id="m" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" autoComplete="off" maxLength={500} /><button className="btn go" disabled={!!pending || !text.trim()}>{pending ? 'Working' : 'Send'}</button></form>
            </section></div>
            <section className="card pad stack" aria-label="What the desk sees">
              <div className="head"><h2>What the desk sees</h2><span className={`pill ${chat.status}`}>{PLAIN[chat.status]}</span></div>
              <dl className="facts"><dt>Shipment</dt><dd className="mono">{chat.shipment.awb}</dd><dt>Status in the TMS</dt><dd>{TMS[chat.shipment.tms] ?? chat.shipment.tms.replaceAll('_', ' ').toLowerCase()}</dd><dt>Next attempt</dt><dd>{chat.shipment.next ? `${chat.shipment.next.date}, ${chat.shipment.next.slot}` : 'None'}</dd><dt>Payment</dt><dd>{TMS[chat.shipment.payment] ?? chat.shipment.payment.replaceAll('_', ' ').toLowerCase()}</dd></dl>
              <Drill chat={chat} onArm={async (on) => { const next = await post(`/api/try/${id}`, { drill: on }); if (next) setChat(next); }} />
              <Timeline events={chat.events} />
            </section>
          </div>
        </>
      )}
    </main>
  );
}

/** Lets the visitor lose a real TMS answer, then shows what the TMS itself recorded. */
function Drill({ chat, onArm }: { chat: Detail; onArm: (on: boolean) => void }) {
  const proof = chat.events.findLast((e) => e.kind === 'proof')?.detail.match(/Sent (\d+) times.* shows it (\d+) time/);
  if (proof) return (
    <div className="drill proved" role="status"><strong>{proof[2]}</strong><p><b>Saved {proof[2] === '1' ? 'once' : `${proof[2]} times`}, sent {proof[1]} times.</b> The first answer was thrown away, so we sent it again with the same key. The number is counted in the courier system&apos;s own timeline.</p></div>
  );
  if (chat.shipment.next || ['stopped', 'closed', 'ops'].includes(chat.stage) || chat.control === 'human') return null;
  return (
    <div className="drill"><p><b>{chat.drill ? 'The next answer will be lost.' : 'Try to make us book twice.'}</b> {chat.drill ? 'Agree a day and say yes. The courier system will save it, and we will throw its answer away.' : 'We can lose the courier system’s answer to your booking, as a bad network would.'}</p>
      <button type="button" className="btn quiet" aria-pressed={chat.drill} onClick={() => onArm(!chat.drill)}>{chat.drill ? 'Switch off' : 'Lose the answer'}</button></div>
  );
}
