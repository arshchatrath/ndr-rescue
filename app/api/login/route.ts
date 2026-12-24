import { allow, fail, ipOf, passwordOk, signIn } from '@/lib/auth';

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (!(await allow(`login:${ipOf(req)}`, 20, 15))) return fail(429, 'Too many tries. Wait 15 minutes.');
  if (!passwordOk(String(b.user ?? ''), String(b.password ?? ''))) return fail(401, 'Wrong user name or password');
  await signIn();
  return Response.json({ ok: true });
}
