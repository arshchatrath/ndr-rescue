import { after } from 'next/server';
import { startConversation } from '@/lib/agent';
import { bodyOf, fail, isOps } from '@/lib/auth';
import { one } from '@/lib/db';
import { listShipments } from '@/lib/desk';
import { tickIfDue } from '@/lib/tick';

export const maxDuration = 120;

export async function GET(req: Request) {
  if (!(await isOps())) return fail(401, 'Please sign in');
  after(tickIfDue);
  const p = new URL(req.url).searchParams;
  const pick = (k: string) => p.get(k) || undefined;
  return Response.json(await listShipments({ status: pick('status'), reason: pick('reason'), brand: pick('brand'), language: pick('language'), source: pick('source'), search: p.get('q')?.trim().slice(0, 60) || undefined, page: Math.min(10_000, Math.max(1, Math.floor(Number(p.get('page'))) || 1)) }));
}

/** Contact a shipment from the backlog by hand. */
export async function POST(req: Request) {
  if (!(await isOps())) return fail(401, 'Please sign in');
  const b = await bodyOf(req);
  const s = await one('select tenant_id, awb from shipments where tenant_id = $1 and awb = $2', [b.tenant_id, b.awb]);
  if (!s) return fail(404, 'No such shipment');
  await startConversation(s.tenant_id, s.awb, 'live');
  const c = await one(`select id from conversations where tenant_id = $1 and awb = $2 order by started_at desc limit 1`, [s.tenant_id, s.awb]);
  return Response.json({ id: c!.id });
}
