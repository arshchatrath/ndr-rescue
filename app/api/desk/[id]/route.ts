import { deskAction } from '@/lib/agent';
import { bodyOf, fail, isOps } from '@/lib/auth';
import { conversationDetail } from '@/lib/desk';
import { q } from '@/lib/db';

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  if (!(await isOps())) return fail(401, 'Please sign in');
  const { id } = await params, reveal = new URL(req.url).searchParams.get('reveal') === '1';
  // The request that shows private details is the one that leaves the record. The page refreshes itself, so once in ten minutes is enough.
  if (reveal) await q(`insert into events (tenant_id, awb, kind, detail) select c.tenant_id, c.awb, 'revealed', 'Desk viewed the phone number and address' from conversations c where c.id = $1
    and not exists (select 1 from events e where e.tenant_id = c.tenant_id and e.awb = c.awb and e.kind = 'revealed' and e.at > now() - interval '10 minutes')`, [id]);
  const d = await conversationDetail(id, reveal);
  return d ? Response.json(d) : fail(404, 'No such conversation');
}
export async function POST(req: Request, { params }: Ctx) {
  if (!(await isOps())) return fail(401, 'Please sign in');
  const { id } = await params;
  const b = await bodyOf(req) as Parameters<typeof deskAction>[1];
  const r = await deskAction(id, b);
  return r.error ? fail(409, r.error) : Response.json(r);
}
