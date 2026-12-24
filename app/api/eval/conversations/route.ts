import { startFromTms } from '@/lib/agent';
import { fail } from '@/lib/auth';
import { TmsRejected, TmsUnavailable, tenantFor } from '@/lib/tms';

export const maxDuration = 300;

export async function POST(req: Request) {
  if (process.env.EVAL_HOOKS !== '1') return fail(404, 'Not found');
  const body = await req.json().catch(() => null);
  if (typeof body?.awb !== 'string' || !body.awb || typeof body?.tms_api_key !== 'string' || !body.tms_api_key) return fail(400, 'awb and tms_api_key are required');
  try {
    const c = await startFromTms(await tenantFor(body.tms_api_key, 'eval'), body.awb, 'eval');
    if (!c) return fail(404, 'No failed delivery found for this awb');
    return Response.json({ conversation_id: c.id, messages: c.messages.map((text) => ({ text })) });
  } catch (e) {
    if (e instanceof TmsRejected) return fail(e.status === 404 ? 404 : e.status === 401 ? 401 : 502, `TMS: ${e.code}`);
    if (e instanceof TmsUnavailable) return fail(503, 'TMS is not answering');
    throw e;
  }
}
