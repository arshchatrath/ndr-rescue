'use client';
import { useCallback, useEffect, useState } from 'react';
import { day } from '../thread';

type Names = Record<string, string>;
interface Data { rows: any[]; counts: Record<string, number>; brands: string[]; syncedAt: string | null }
const EMPTY = { status: '', reason: '', brand: '', language: '', source: '', q: '', page: 1 };
export type Filters = typeof EMPTY;

export function Board({ labels, first }: { first: Partial<Filters>; labels: { statuses: Names; reasons: Names; languages: Names; sources: Names } }) {
  const [f, setF] = useState<Filters>({ ...EMPTY, ...first }), [data, setData] = useState<Data | null>(null), [error, setError] = useState('');
  const load = useCallback(async (signal?: AbortSignal) => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
    const res = await fetch(`/api/desk?${qs}`, { signal }).catch(() => null);
    if (signal?.aborted) return;
    if (res?.status === 401) location.href = '/login';
    else if (res?.ok) { setData(await res.json()); setError(''); }
    else setError('Could not refresh the list. Trying again shortly.');
  }, [f]);
  useEffect(() => {
    const stop = new AbortController();
    // The address bar keeps the filters, so a view can be shared or reloaded.
    const qs = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !(k === 'page' && v === 1)).map(([k, v]) => [k, String(v)])).toString();
    history.replaceState(null, '', qs ? `/desk?${qs}` : '/desk');
    const soon = setTimeout(() => load(stop.signal), f.q ? 250 : 0);
    const t = setInterval(() => { if (!document.hidden) load(stop.signal); }, 6000);
    return () => { stop.abort(); clearTimeout(soon); clearInterval(t); };
  }, [load, f]);

  const set = (k: string, v: string | number) => setF((o) => ({ ...o, page: 1, [k]: v }));
  const total = Object.values(data?.counts ?? {}).reduce((a, b) => a + b, 0);
  const shown = f.status ? data?.counts[f.status] ?? 0 : total;
  const select = (k: 'reason' | 'brand' | 'language' | 'source', name: string, options: [string, string][]) => (
    <label className="field">{name}<select value={f[k]} onChange={(e) => set(k, e.target.value)}><option value="">All</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );
  const checked = data && (data.syncedAt ? Math.floor((Date.now() - Date.parse(data.syncedAt)) / 60_000) : Infinity);
  async function contact(r: any) {
    const res = await fetch('/api/desk', { method: 'POST', body: JSON.stringify({ tenant_id: r.tenant_id, awb: r.awb }) }).catch(() => null);
    if (res?.ok) location.href = `/desk/${(await res.json()).id}`;
    else setError('Could not start the chat. Please try again.');
  }
  return (
    <>
      <div className="head"><div><h1>Live desk</h1><p className="muted">{data ? `${(data.counts.needs_human ?? 0).toLocaleString('en-IN')} waiting for a person, ${total.toLocaleString('en-IN')} shipments` : 'Loading shipments'}</p>
        {checked != null && (checked > 20 ? <p className="error small" role="status">{checked === Infinity ? 'The TMS has not been checked yet.' : `The TMS was last checked ${checked < 120 ? `${checked} minutes` : `${Math.round(checked / 60)} hours`} ago. Checking again now.`}</p> : <p className="small muted">TMS checked {checked < 1 ? 'just now' : `${checked} min ago`}</p>)}</div>
        <div className="filters"><label className="field">Search<input type="search" value={f.q} onChange={(e) => set('q', e.target.value)} placeholder="AWB, name or phone" maxLength={60} /></label>{select('reason', 'Reason', Object.entries(labels.reasons))}{select('brand', 'Brand', (data?.brands ?? []).map((b) => [b, b]))}{select('language', 'Language', Object.entries(labels.languages))}{select('source', 'Source', Object.entries(labels.sources))}</div></div>
      <div className="tabs" role="group" aria-label="Status"><button className="tab" aria-pressed={!f.status} onClick={() => set('status', '')}>All<span>{data ? total : ''}</span></button>
        {Object.entries(labels.statuses).map(([k, l]) => <button key={k} className={`tab${k === 'needs_human' && data?.counts[k] ? ' hot' : ''}`} aria-pressed={f.status === k} onClick={() => set('status', k)}>{l}<span>{data ? data.counts[k] ?? 0 : ''}</span></button>)}</div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="card scroll"><table className="rows"><thead><tr><th>Status</th><th>Customer</th><th>Why it failed</th><th>Brand</th><th>Language</th><th>Source</th><th className="num">Last activity</th></tr></thead><tbody>
        {data?.rows.map((r) => <tr key={r.id ?? r.awb} className={r.status}><td><span className={`pill ${r.status}`}>{labels.statuses[r.status]}</span>{r.status === 'needs_human' && <div className="small muted">{r.human_reason}</div>}</td>
          <td>{r.id ? <a href={`/desk/${r.id}`}>{r.name}</a> : r.name}<div className="small muted">{r.city}, phone ending {r.phone_end}</div></td><td>{labels.reasons[r.reason_code] ?? r.reason_code}</td><td className="extra">{r.brand}</td><td className="extra">{labels.languages[r.language] ?? ''}</td>
          <td className={r.id ? 'extra' : undefined}>{r.id ? labels.sources[r.source] : <button className="btn quiet slim" onClick={() => contact(r)}>Contact</button>}</td><td className="num small muted nowrap">{day(r.touched)}</td></tr>)}
        {!data && !error && Array.from({ length: 8 }, (_, i) => <tr key={i} aria-hidden>{Array.from({ length: 7 }, (_, j) => <td key={j} className={j > 1 ? 'extra' : undefined}><span className="wait" /></td>)}</tr>)}
        {data && !data.rows.length && <tr><td colSpan={7} className="empty muted"><p style={{ marginBottom: 12 }}>No shipments match these filters.</p><button className="btn quiet slim" onClick={() => setF(EMPTY)}>Clear filters</button></td></tr>}
      </tbody></table></div>
      {shown > 50 && <div className="row"><button className="btn quiet" disabled={f.page === 1} onClick={() => set('page', f.page - 1)}>Previous</button><span className="muted small">Page {f.page} of {Math.ceil(shown / 50)}</span><button className="btn quiet" disabled={f.page * 50 >= shown} onClick={() => set('page', f.page + 1)}>Next</button></div>}
    </>
  );
}
