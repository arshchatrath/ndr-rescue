import { deskAction } from '@/lib/agent';
import { fail, isOps } from '@/lib/auth';
import { conversationDetail } from '@/lib/desk';
import { logEvent } from '@/lib/writes';
import { one } from '@/lib/db';

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  if (!(await isOps())) return fail(401, 'Please sign in');
  const d = await conversationDetail((await params).id, new URL(req.url).searchParams.get('reveal') === '1');
  return d ? Response.json(d) : fail(404, 'No such conversation');
}
export async function POST(req: Request, { params }: Ctx) {
  if (!(await isOps())) return fail(401, 'Please sign in');
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  if (b.type === 'reveal') {
    const c = await one('select tenant_id, awb from conversations where id = $1', [id]);
    if (c) await logEvent(c.tenant_id, c.awb, 'revealed', 'Desk viewed the phone number and address');
    return Response.json({});
  }
  const r = await deskAction(id, b);
  return r.error ? fail(409, r.error) : Response.json(r);
}
