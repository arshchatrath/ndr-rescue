'use client';
import { useState } from 'react';

const ACTIONS = [['reattempt', 'Book a new slot'], ['address', 'Fix the address'], ['prepaid', 'Switch to online payment'], ['rto', 'Confirm a return']];
const LANGS = [['en', 'English'], ['hi', 'Hindi'], ['hinglish', 'Hinglish'], ['ta', 'Tamil']];

export function BrandForm({ row }: { row: { brand: string; tone: string; actions: string[]; languages: string[] } }) {
  const [note, setNote] = useState('');
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setNote('Saving');
    const res = await fetch('/api/brands', { method: 'POST', body: JSON.stringify({ brand: row.brand, tone: d.get('tone'), actions: d.getAll('actions'), languages: d.getAll('languages') }) }).catch(() => null);
    setNote(res?.ok ? 'Saved' : 'Could not save. Please try again.');
  }
  const checks = (title: string, name: string, all: string[][], on: string[], fixed: string) => <fieldset className="checks"><legend>{title}</legend>{all.map(([v, l]) => <label key={v}><input type="checkbox" name={name} value={v} defaultChecked={on.includes(v)} disabled={v === fixed} />{l}</label>)}</fieldset>;
  return (
    <form className="card pad gap" onSubmit={save} onChange={() => setNote('')}>
      <div className="head"><h2>{row.brand}</h2><label className="row muted">Tone<select name="tone" defaultValue={row.tone}><option value="friendly">Friendly</option><option value="formal">Formal</option></select></label></div>
      {checks('The bot may', 'actions', ACTIONS, row.actions, 'reattempt')}{checks('Languages', 'languages', LANGS, row.languages, 'en')}
      <div className="row"><button className="btn">Save</button><span className="small muted" role="status">{note}</span></div>
    </form>
  );
}
