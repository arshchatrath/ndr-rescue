import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { hash, sameText } from './crypto.ts';
import { one, q } from './db.ts';

const COOKIE = 'ops';
const HOURS = 24;

export function passwordOk(user: string, password: string) {
  const { OPS_USER, OPS_PASSWORD } = process.env;
  if (!OPS_USER || !OPS_PASSWORD) return false;
  return [sameText(user, OPS_USER), sameText(password, OPS_PASSWORD)].every(Boolean);
}
export async function signIn() {
  const until = String(Date.now() + HOURS * 36e5);
  (await cookies()).set(COOKIE, `${until}.${hash(`ops:${until}`)}`, { httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL, path: '/', maxAge: HOURS * 3600 });
}
export const signOut = async () => (await cookies()).delete(COOKIE);
export async function isOps() {
  const [until, sig] = ((await cookies()).get(COOKIE)?.value ?? '').split('.');
  return !!sig && Number(until) > Date.now() && sameText(sig, hash(`ops:${until}`));
}
export async function opsPage() {
  if (!(await isOps())) redirect('/login');
}

/** Small limiter for public pages. Counts first, then records. */
export async function allow(bucket: string, max: number, minutes: number) {
  return !!(await one(`insert into rate_hits (bucket) select $1 where (select count(*) from rate_hits where bucket = $1 and at > now() - $2 * interval '1 minute') < $3 returning bucket`, [bucket, minutes, max]));
}
export const ipOf = (req: Request) => hash(req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local');
export const fail = (status: number, error: string) => Response.json({ error }, { status });
/** The request body as an object. Broken JSON, null or a list becomes an empty one, and then each route's own checks answer. */
export const bodyOf = async (req: Request): Promise<Record<string, any>> => {
  const b = await req.json().catch(() => null);
  return b && typeof b === 'object' && !Array.isArray(b) ? b : {};
};
