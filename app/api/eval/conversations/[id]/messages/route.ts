import { handleCustomer } from '@/lib/agent';
import { fail } from '@/lib/auth';
import { one } from '@/lib/db';

export const maxDuration = 300;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.EVAL_HOOKS !== '1') return fail(404, 'Not found');
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (typeof body?.text !== 'string') return fail(400, 'text is required');
  const c = await one(`select 1 as x from conversations where id = $1 and source = 'eval'`, [id]);
  const replies = c && (await handleCustomer(id, body.text.slice(0, 2000)));
  if (!replies) return fail(404, 'No such conversation');
  return Response.json({ messages: replies.map((text) => ({ text })) });
}
