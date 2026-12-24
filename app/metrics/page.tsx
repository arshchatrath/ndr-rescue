import { opsPage } from '@/lib/auth';
import { INR_PER_USD, REASONS, SOURCES, metrics } from '@/lib/desk';
import { Nav } from '../nav';

export const dynamic = 'force-dynamic';
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'No data');
const span = (s: number | null) => (s == null ? 'No data' : s < 90 ? `${Math.round(s)} sec` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

export default async function Metrics({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  await opsPage();
  const { source } = await searchParams;
  const pick = source && source in SOURCES ? source : null;
  const { total: t, byReason, byBrand, syncedAt } = await metrics(pick);
  const cost = t.rescued && t.usd ? (t.usd * INR_PER_USD) / t.rescued : null;
  const table = (title: string, rows: any[], names: Record<string, string> = {}) => (
    <div className="tray"><section className="card"><h2 style={{ padding: '20px 14px 4px' }}>{title}</h2><div className="scroll"><table><thead><tr><th>Name</th><th className="num">Contacted</th><th className="num">Rescued</th><th className="num">Share</th><th><span className="sr">Chart</span></th></tr></thead><tbody>
      {rows.map((r) => <tr key={r.label}><td>{names[r.label] ?? r.label}</td><td className="num">{r.contacted}</td><td className="num">{r.rescued}</td><td className="num">{pct(r.rescued, r.contacted)}</td><td><div className="bar" title={`${r.rescued} of ${r.contacted}`}><i style={{ width: `${(r.rescued / r.contacted) * 100}%` }} /></div></td></tr>)}
      {!rows.length && <tr><td colSpan={5} className="muted">Nobody has been contacted yet.</td></tr>}</tbody></table></div></section></div>
  );
  return (
    <main className="wrap"><Nav at="/metrics" />
      <div className="head"><div><h1>Metrics</h1><p className="muted">{syncedAt ? `TMS last checked ${syncedAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'TMS not checked yet'}</p></div>
        <nav className="tabs" aria-label="Source"><a className="tab" style={{ textDecoration: 'none', ...(pick ? {} : { background: 'var(--ink)', color: '#fff' }) }} aria-current={pick ? undefined : 'page'} href="/metrics">All</a>{Object.entries(SOURCES).map(([k, l]) => <a key={k} className="tab" style={{ textDecoration: 'none', ...(pick === k ? { background: 'var(--ink)', color: '#fff' } : {}) }} aria-current={pick === k ? 'page' : undefined} href={`/metrics?source=${k}`}>{l}</a>)}</nav></div>
      <div className="tray"><section className="card pad gap" style={{ gap: 28 }}>
        <dl className="figures" style={{ margin: 0 }}>
          <div><dt>Rescued</dt><dd>{pct(t.rescued, t.contacted)}<small>{t.rescued} of {t.contacted} contacted</small></dd></div>
          <div><dt>Contacted</dt><dd>{t.contacted}<small>{t.replied} replied, {t.picked_up} of {t.called} calls answered</small></dd></div>
          <div><dt>Resolved</dt><dd>{t.resolved}<small>{t.with_people} now with people</small></dd></div>
          <div><dt>Median time to resolve</dt><dd>{span(t.median_s)}<small>Target: under 2 hours</small></dd></div>
          <div><dt>AI cost per rescue</dt><dd>{cost == null ? 'No data' : `Rs ${cost.toFixed(2)}`}<small>Target: under Rs 10</small></dd></div>
          <div><dt>Contacted within 30 min</dt><dd>{pct(t.in_30, t.live)}<small>Live shipments only, {t.in_30} of {t.live}</small></dd></div>
        </dl>
        <p className="small muted" style={{ maxWidth: '80ch' }}>Rescued means a new slot, a corrected address or online payment is saved in the TMS and the parcel is not being returned. The sandbox never reports a completed delivery, so this is not yet a delivery rate. AI cost uses Rs {INR_PER_USD} to the dollar and leaves out WhatsApp fees.{pick === 'sim' || !pick ? ' Simulated chats play our own test messages with invented customers against a local copy of the TMS, so their timings are not real.' : ''}</p>
      </section></div>
      <div className="split" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>{table('By reason', byReason, REASONS)}{table('By brand', byBrand)}</div>
    </main>
  );
}
