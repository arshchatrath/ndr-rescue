import { LoginForm } from './form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Desk sign in' };
export default function Login() {
  // Only for the public pilot, where every record is test data.
  const demo = process.env.SHOW_TEST_LOGIN === '1' ? { user: process.env.OPS_USER ?? '', password: process.env.OPS_PASSWORD ?? '' } : null;
  return (
    <main id="main" className="gate">
      <div><a href="/">NDR Rescue</a><h1>The desk for parcels that did not arrive</h1><p>Every failed delivery, its chat, and a way to step in.</p></div>
      <div className="gap"><h2 style={{ fontSize: 26 }}>Sign in</h2><LoginForm demo={demo} /></div>
    </main>
  );
}
