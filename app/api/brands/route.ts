import { fail, isOps } from '@/lib/auth';
import { one, q } from '@/lib/db';

const ACTIONS = ['reattempt', 'address', 'prepaid', 'rto'], LANGS = ['en', 'hi', 'hinglish', 'ta'];

export async function POST(req: Request) {
  if (!(await isOps())) return fail(401, 'Please sign in');
  const b = await req.json().catch(() => ({}));
  if (!(await one('select 1 as x from shipments where brand = $1 limit 1', [b.brand]))) return fail(404, 'Unknown brand');
  const actions = ACTIONS.filter((a) => a === 'reattempt' || b.actions?.includes(a));
  const languages = LANGS.filter((l) => l === 'en' || b.languages?.includes(l));
  await q(`insert into brand_config (brand, tone, actions, languages) values ($1, $2, $3, $4)
    on conflict (brand) do update set tone = excluded.tone, actions = excluded.actions, languages = excluded.languages`, [b.brand, b.tone === 'formal' ? 'formal' : 'friendly', actions, languages]);
  return Response.json({ ok: true });
}
