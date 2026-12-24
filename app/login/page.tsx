import { LoginForm } from './form';

export const dynamic = 'force-dynamic';
export default function Login() {
  // Only for the public pilot, where every record is test data.
  const demo = process.env.SHOW_TEST_LOGIN === '1' ? { user: process.env.OPS_USER ?? '', password: process.env.OPS_PASSWORD ?? '' } : null;
  return (
    <main className="wrap" style={{ minHeight: '100dvh', placeContent: 'center' }}>
      <div className="tray" style={{ width: 'min(400px, calc(100vw - 24px))' }}><div className="card pad gap"><h1>Desk sign in</h1><LoginForm demo={demo} /></div></div>
    </main>
  );
}
