import { handleCustomer } from '@/lib/agent';
import { bodyOf, allow, fail } from '@/lib/auth';
import { one } from '@/lib/db';
import { conversationDetail } from '@/lib/desk';
import { followUp } from '@/lib/tick';

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };
const isTry = (id: string) => one(`select 1 as x from conversations where id = $1 and source = 'try'`, [id]);

export async function GET(_: Request, { params }: Ctx) {
  const { id } = await params;
  if (!(await isTry(id))) return fail(404, 'No such chat');
  await followUp(id, 2, 2); // here silence is measured in minutes, so visitors can see the reminder
  return Response.json(await conversationDetail(id, false));
}
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const b = await bodyOf(req);
  if (typeof b.drill === 'boolean') {
    if (!(await one(`update conversations set drill = $2 where id = $1 and source = 'try' returning id`, [id, b.drill]))) return fail(404, 'No such chat');
    return Response.json(await conversationDetail(id, false));
  }
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, 500) : '';
  if (!text) return fail(400, 'Write a message first');
  if (!(await isTry(id))) return fail(404, 'No such chat');
  if (!(await allow(`chat:${id}`, 40, 60))) return fail(429, 'This chat has reached its limit. Start a new one.');
  await handleCustomer(id, text);
  return Response.json(await conversationDetail(id, false));
}
