'use client';
import { useCallback, useEffect, useState } from 'react';
import { day } from '../thread';

type Names = Record<string, string>;
interface Data { rows: any[]; counts: Record<string, number>; brands: string[] }
const EMPTY = { status: '', reason: '', brand: '', language: '', source: '', page: 1 };

export function Board({ labels }: { labels: { statuses: Names; reasons: Names; languages: Names; sources: Names } }) {
  const [f, setF] = useState(EMPTY), [data, setData] = useState<Data | null>(null), [error, setError] = useState('');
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
    load(stop.signal);
    const t = setInterval(() => { if (!document.hidden) load(stop.signal); }, 6000);
    return () => { stop.abort(); clearInterval(t); };
  }, [load]);

  const set = (k: string, v: string | number) => setF((o) => ({ ...o, page: 1, [k]: v }));
  const total = Object.values(data?.counts ?? {}).reduce((a, b) => a + b, 0);
  const shown = f.status ? data?.counts[f.status] ?? 0 : total;
  const select = (k: 'reason' | 'brand' | 'language' | 'source', name: string, options: [string, string][]) => (
    <label className="field">{name}<select value={f[k]} onChange={(e) => set(k, e.target.value)}><option value="">All</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );
  async function contact(r: any) {
    const res = await fetch('/api/desk', { method: 'POST', body: JSON.stringify({ tenant_id: r.tenant_id, awb: r.awb }) }).catch(() => null);
    if (res?.ok) location.href = `/desk/${(await res.json()).id}`;
    else setError('Could not start the chat. Please try again.');
  }
  return (
    <>
      <div className="head"><div><h1>Live desk</h1><p className="muted">{data ? `${(data.counts.needs_human ?? 0).toLocaleString('en-IN')} waiting for a person, ${total.toLocaleString('en-IN')} shipments` : 'Loading shipments'}</p></div>
        <div className="filters">{select('reason', 'Reason', Object.entries(labels.reasons))}{select('brand', 'Brand', (data?.brands ?? []).map((b) => [b, b]))}{select('language', 'Language', Object.entries(labels.languages))}{select('source', 'Source', Object.entries(labels.sources))}</div></div>
      <div className="tabs" role="group" aria-label="Status"><button className="tab" aria-pressed={!f.status} onClick={() => set('status', '')}>All<span>{total}</span></button>
        {Object.entries(labels.statuses).map(([k, l]) => <button key={k} className="tab" aria-pressed={f.status === k} onClick={() => set('status', k)}>{l}<span>{data?.counts[k] ?? 0}</span></button>)}</div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tray"><div className="card scroll"><table className="rows"><thead><tr><th>Status</th><th>Customer</th><th>Why it failed</th><th>Brand</th><th>Language</th><th>Source</th><th className="num">Last activity</th></tr></thead><tbody>
        {data?.rows.map((r) => <tr key={r.id ?? r.awb}><td><span className={`pill ${r.status}`}>{labels.statuses[r.status]}</span>{r.status === 'needs_human' && <div className="small muted" style={{ marginTop: 4 }}>{r.human_reason}</div>}</td>
          <td>{r.id ? <a href={`/desk/${r.id}`}>{r.name}</a> : r.name}<div className="small muted">{r.city}, phone ending {r.phone_end}</div></td><td>{labels.reasons[r.reason_code] ?? r.reason_code}</td><td>{r.brand}</td><td>{labels.languages[r.language] ?? ''}</td>
          <td>{r.id ? labels.sources[r.source] : <button className="btn quiet" style={{ minHeight: 32, padding: '0 12px', fontSize: 13 }} onClick={() => contact(r)}>Contact</button>}</td><td className="num small muted" style={{ whiteSpace: 'nowrap' }}>{day(r.touched)}</td></tr>)}
        {data && !data.rows.length && <tr><td colSpan={7} className="muted" style={{ padding: 32 }}>No shipments match these filters. <button className="tab" onClick={() => setF(EMPTY)}>Clear filters</button></td></tr>}
      </tbody></table></div></div>
      {shown > 50 && <div className="row"><button className="btn quiet" disabled={f.page === 1} onClick={() => set('page', f.page - 1)}>Previous</button><span className="muted small">Page {f.page} of {Math.ceil(shown / 50)}</span><button className="btn quiet" disabled={f.page * 50 >= shown} onClick={() => set('page', f.page + 1)}>Next</button></div>}
    </>
  );
}
