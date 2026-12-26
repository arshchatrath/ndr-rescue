import { addDays, formatDay, istToday, weekday, type Lang } from '@/lib/clock';
import { REPLIES, SLOT_NAME, render } from '@/lib/replies';
import { Demo, type Script } from './demo';
import { Nav } from './nav';

export const revalidate = 3600; // the example books a real day, so it must not go stale

const YES: Record<Lang, [name: string, want: string, yes: string]> = {
  en: ['English', 'Yes, I still want it.', 'Yes'], hinglish: ['Hinglish', 'Haan, chahiye.', 'Haan'], hi: ['हिन्दी', 'हाँ, चाहिए।', 'हाँ'], ta: ['தமிழ்', 'ஆமாம், வேண்டும்.', 'ஆமாம்'],
};
const REASONS = [
  ['CUSTOMER_NOT_REACHABLE', 'Not reachable', 'open_unreachable', 'A new day and slot', 'M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3M16 3l5 5M21 3l-5 5'],
  ['ADDRESS_ISSUE', 'Address problem', 'open_address', 'The corrected address', 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21M12 6.5v3.5M12 12.8v.2'],
  ['COD_NOT_READY', 'Cash not ready', 'open_cod', 'Online payment, or a new slot', 'M7 4h10M7 8.5h10M7 13h3.5a4.5 4.5 0 0 0 0-9M7 13l7 7'],
  ['CUSTOMER_REFUSED', 'Refused at the door', 'open_refused', 'A new slot, or a return', 'M4 8l8-4 8 4v8l-8 4-8-4zM9 10l6 5M15 10l-6 5'],
  ['FUTURE_DELIVERY_REQUESTED', 'Asked for later', 'open_future', 'The day they pick', 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 13v2.5l2 1'],
] as const;
const DESK = [
  ['needs_human', 'Needs a person', 'Asked for a discount twice', 'Kabir', 'Pune', 'Refused at the door', 'Hinglish', '2 min ago'],
  ['with_human', 'With a person', '', 'Meena', 'Chennai', 'Address problem', 'Tamil', '4 min ago'],
  ['fixed', 'Fix saved', '', 'Asha', 'Mumbai', 'Not reachable', 'English', '6 min ago'],
  ['waiting', 'Waiting for customer', '', 'Ravi', 'Delhi', 'Cash not ready', 'Hindi', '9 min ago'],
  ['opted_out', 'Opted out', '', 'Farah', 'Mumbai', 'Asked for later', 'English', '15 min ago'],
];

export default function Home() {
  const next = addDays(istToday(), 1), date = weekday(next) === 0 ? addDays(next, 1) : next; // no Sunday deliveries
  const scripts = (Object.keys(YES) as Lang[]).map((lang): Script => {
    const [name, want, yes] = YES[lang], v = { day: formatDay(date, lang), slot: SLOT_NAME.evening[lang] };
    return { lang: lang === 'hinglish' ? 'hi-Latn' : lang, name, lines: [['bot', REPLIES.open_unreachable[lang]], ['customer', `${want} ${v.day}, ${v.slot}`], ['bot', render('confirm_reattempt', lang, v)], ['customer', yes], ['bot', render('done_reattempt', lang, v)]] };
  });
  return (
    <div className="home"><Nav at="/" />
      <main id="main">
        <section className="hero" data-enter><div className="wrap">
          <div className="say"><h1>Failed deliveries, rebooked over chat</h1>
            <p className="sub">When a Dellivery courier comes back with the parcel, NDR Rescue messages the customer in English, Hindi, Hinglish or Tamil, agrees a fix, and saves it in the courier system once.</p>
            <div className="row"><a className="btn gold" href="/try">Start a chat</a><a className="btn ghost" href="/desk">Open the desk</a></div></div>
          <Demo scripts={scripts} when={`${formatDay(date, 'en')} evening`} />
        </div></section>

        <section className="band white"><div className="wrap">
          <h2>Five reasons a delivery fails, five first questions</h2>
          <ul className="reasons">{REASONS.map(([code, name, key, saved, icon]) => <li key={code}><a href={`/try?reason=${code}`}><b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icon} /></svg>{name}</b><span className="muted">{REPLIES[key].en}</span><span><span className="small muted">Saved after a yes</span><br />{saved}</span><span className="try">Try it</span></a></li>)}</ul>
        </div></section>

        <section className="band"><div className="wrap twice">
          <div><h2>Try to make it book twice</h2>
            <p className="intro">Courier systems sometimes save a booking and then lose the answer. A bot that tries again sends two couriers. On the test page you can lose that answer yourself, on a real booking in the sandbox, and see what the courier system recorded.</p>
            <a className="btn go" href="/try?drill=1">Break a booking</a></div>
          <div className="card pad stack"><p className="muted">What you will see</p><ol className="line">
            <li className="tms_write"><span>The customer says yes, and we send the booking</span></li>
            <li className="tms_retry"><span>The courier system saves it, and its answer is lost</span></li>
            <li className="tms_retry"><span>We send it again with the same key</span></li>
            <li className="proof"><span>We read the courier system&apos;s own timeline</span></li></ol>
            <div className="drill proved"><strong>1</strong><p><b>Saved once, sent 2 times.</b> The booking is also one row in our database, so two clicks or two servers cannot make a second one.</p></div></div>
        </div></section>

        <section className="band white"><div className="wrap">
          <h2>One desk for every parcel the bot cannot settle</h2>
          <p className="intro">A second request for money off, an unclear reply, a wrong number or silence goes to a person, with the whole chat and the reason. They can take over any chat, book the slot themselves, then hand it back.</p>
          <div className="card frame"><table className="rows"><caption>Example with invented customers</caption><thead><tr><th>Status</th><th>Customer</th><th>Why it failed</th><th>Language</th><th className="num">Last activity</th></tr></thead><tbody>
            {DESK.map(([s, label, why, name, city, reason, lang, at]) => <tr key={name} className={s}><td><span className={`pill ${s}`}>{label}</span>{why && <div className="small muted">{why}</div>}</td><td><b>{name}</b><div className="small muted">{city}</div></td><td>{reason}</td><td className="extra">{lang}</td><td className="num small muted nowrap">{at}</td></tr>)}
          </tbody></table></div>
        </div></section>

        <section className="close"><div className="wrap">
          <div className="two">
            <div><h2>New test chats settled correctly</h2><p className="score" style={{ marginTop: 40 }}>37<small> of 40</small></p><p className="soft">Forty chats the bot had never seen, scored once on 27 December, before any fix was made for them. A chat counts only if the right change, and nothing else, reached the courier system. Without the AI, our rules alone settled 34.</p>
              <div className="row"><a className="btn gold" href="/try">Start a chat</a><a className="btn ghost" href="/desk">Open the desk</a></div></div>
            <ul className="never"><li>Nothing is saved until the customer says yes.</li><li>The AI only reads messages. Every reply is a sentence we wrote.</li><li>No discount, refund or free delivery is ever promised.</li><li>After STOP, every chat with that phone ends.</li></ul>
          </div>
          <footer className="foot"><span>A pilot for Dellivery. All customers, brands and orders are test data.</span><a href="https://github.com/arshchatrath/ndr-rescue">Read the code on GitHub</a></footer>
        </div></section>
      </main>
    </div>
  );
}
