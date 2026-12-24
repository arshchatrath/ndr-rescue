import { randomUUID } from 'node:crypto';
import { saveShipments, startConversation } from '@/lib/agent';
import { allow, fail, ipOf } from '@/lib/auth';
import { REASONS } from '@/lib/desk';
import { Tms, TmsUnavailable, tenantFor } from '@/lib/tms';

export const maxDuration = 60;

/** Creates one fresh test failure in the sandbox and starts a chat about it. */
export async function POST(req: Request) {
  const key = process.env.TMS_API_KEY;
  if (!key) return fail(503, 'The TMS key is not set up');
  const b = await req.json().catch(() => ({}));
  if (!(b.reason in REASONS)) return fail(400, 'Choose a reason');
  if (!(await allow(`try:${ipOf(req)}`, 12, 60)) || !(await allow('try:all', 60, 60))) return fail(429, 'Many people are trying this right now. Please come back in an hour.');
  const language = ['en', 'hi', 'ta'].includes(b.language) ? b.language : null;
  const tenant = await tenantFor(key, 'live');
  try {
    const ndr = await new Tms(tenant, { deadlineMs: 40_000 }).call('POST', '/v1/sandbox/ndr', { reason_code: b.reason, language, customer_name: 'Asha Verma' }, randomUUID());
    await saveShipments(tenant, [ndr]);
    return Response.json({ id: (await startConversation(tenant, ndr.awb, 'try')).id });
  } catch (e) {
    if (e instanceof TmsUnavailable) return fail(503, 'The courier system is not answering. Please try again in a minute.');
    throw e;
  }
}
