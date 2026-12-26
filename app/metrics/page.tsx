import { opsPage } from '@/lib/auth';
import { INR_PER_USD, REASONS, SOURCES, WHATSAPP_INR, metrics } from '@/lib/desk';
import { Nav } from '../nav';

export const metadata = { title: 'Metrics' };
export const dynamic = 'force-dynamic';
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'No data');
const span = (s: number | null) => (s == null ? 'No data' : s < 90 ? `${Math.round(s)} sec` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

export default async function Metrics({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  await opsPage();
  const { source } = await searchParams;
  const pick = source === 'all' ? null : source && Object.hasOwn(SOURCES, source) ? source : 'live';
  const { total: t, byReason, byBrand, syncedAt } = await metrics(pick);
  const cost = t.rescued ? (t.usd * INR_PER_USD + t.sent * WHATSAPP_INR) / t.rescued : null;
  const table = (title: string, rows: any[], names: Record<string, string> = {}) => (
    <section className="card"><h2 style={{ padding: '20px 16px 4px' }}>{title}</h2><div className="scroll"><table><thead><tr><th>Name</th><th className="num">Contacted</th><th className="num">Rescued</th><th className="num">Share</th><th><span className="sr">Chart</span></th></tr></thead><tbody>
      {rows.map((r) => <tr key={r.label}><td>{names[r.label] ?? r.label}</td><td className="num">{r.contacted}</td><td className="num">{r.rescued}</td><td className="num">{pct(r.rescued, r.contacted)}</td><td><div className="bar" title={`${r.rescued} of ${r.contacted}`}><i style={{ width: `${(r.rescued / r.contacted) * 100}%` }} /></div></td></tr>)}
      {!rows.length && <tr><td colSpan={5} className="muted">Nobody has been contacted yet.</td></tr>}</tbody></table></div></section>
  );
  return (
    <><Nav at="/metrics" ops /><main id="main" className="wrap">
      <div className="head"><div><h1>Metrics</h1><p className="muted">{syncedAt ? `TMS last checked ${syncedAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'TMS not checked yet'}</p></div>
        <nav className="tabs" aria-label="Source">{Object.entries(SOURCES).map(([k, l]) => <a key={k} className="tab" aria-current={pick === k ? 'page' : undefined} href={`/metrics?source=${k}`}>{l}</a>)}<a className="tab" aria-current={pick ? undefined : 'page'} href="/metrics?source=all">All</a></nav></div>
      <section className="card lead" aria-label="Rescued">
        <div className="gap"><h2>Rescued</h2><p className="big">{pct(t.rescued, t.contacted)}</p><div><p>{t.rescued} of {t.contacted} contacted</p>{t.rescued > 0 && <p className="small soft">Return freight avoided if every visit succeeds: Rs {(t.rescued * 150).toLocaleString('en-IN')} to {(t.rescued * 200).toLocaleString('en-IN')}</p>}</div></div>
        <div className="gap"><h2>Out of everyone contacted</h2><dl className="steps">
          {[['Contacted', t.contacted], ['Replied', t.replied], ['Resolved', t.resolved], ['Rescued', t.rescued]].map(([name, n]) => <div key={name}><dt>{name}</dt><dd className="bar"><i style={{ width: `${t.contacted ? (n / t.contacted) * 100 : 0}%` }} /></dd><dd>{n}</dd></div>)}
        </dl><p className="small muted">Not counted as resolved: {t.opted_out} said STOP and {t.closed} were closed. {t.returned} parcels are going back. {t.picked_up} of {t.called} calls answered.</p></div>
      </section>
      {pick === 'live' && !t.replied && <p className="why">No live customer has replied yet, because the pilot has no WhatsApp line. See the chats people had with this bot under <a href="/metrics?source=try">Try</a>, or the test run with invented customers under <a href="/metrics?source=sim">Simulated</a>.</p>}
      <dl className="card figures">
        <div><dt>Median time to resolve</dt><dd>{span(t.median_s)}<small>Target: under 2 hours</small></dd></div>
        <div><dt>Estimated cost per rescue</dt><dd>{cost == null ? 'No data' : `Rs ${cost.toFixed(2)}`}<small>Target: under Rs 10</small></dd></div>
        <div><dt>Contacted within 30 min</dt><dd>{pct(t.in_30, t.live)}<small>Live shipments only, {t.in_30} of {t.live}</small></dd></div>
        <div><dt>With people now</dt><dd>{t.with_people}<small>Waiting for the desk, or being handled</small></dd></div>
      </dl>
      <p className="small muted" style={{ maxWidth: '80ch' }}>Rescued means a new delivery visit is booked in the TMS. A corrected address or an online payment alone does not count. The sandbox never reports a completed delivery, so this is not yet a delivery rate. The cost is an estimate: AI at list price, though we use the free limits, at Rs {INR_PER_USD} to the dollar, plus an assumed Rs {WHATSAPP_INR} for each WhatsApp message we send. Return freight uses the Rs 150 to 200 per parcel in the client&apos;s brief.{pick === 'sim' || !pick ? ' Simulated chats play our own test messages with invented customers against a local copy of the TMS, so their timings are not real.' : ''}</p>
      <div className="halves">{table('By reason', byReason, REASONS)}{table('By brand', byBrand)}</div>
    </main></>
  );
}
