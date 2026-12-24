import { fail } from '@/lib/auth';
import { sameText } from '@/lib/crypto';
import { tick } from '@/lib/tick';

export const maxDuration = 120;

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameText(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) return fail(401, 'Unauthorised');
  return Response.json(await tick());
}
