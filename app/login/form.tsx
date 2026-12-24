'use client';
import { useEffect, useState } from 'react';

export function LoginForm({ demo }: { demo: { user: string; password: string } | null }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(true);
  useEffect(() => setBusy(false), []); // until then a click would send the form the old way, with the password in the address bar
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch('/api/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) }).catch(() => null);
    if (res?.ok) location.href = '/desk';
    else { setError((await res?.json().catch(() => null))?.error ?? 'Could not sign in. Check your connection.'); setBusy(false); }
  }
  return (
    <form className="gap" onSubmit={submit}>
      <label className="field">User name<input name="user" autoComplete="username" required defaultValue={demo?.user} /></label>
      <label className="field">Password<input name="password" type="password" autoComplete="current-password" required defaultValue={demo?.password} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn go" disabled={busy}>Sign in</button>
      {demo && <p className="small muted">The test login is already filled in: <span className="mono">{demo.user}</span> and <span className="mono">{demo.password}</span>. Everything inside is test data.</p>}
    </form>
  );
}
