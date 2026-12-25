import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { saveShipments, startConversation } from '@/lib/agent';
import { bodyOf, allow, fail, ipOf } from '@/lib/auth';
import { REASONS } from '@/lib/desk';
import { tickIfDue } from '@/lib/tick';
import { Tms, TmsUnavailable, tenantFor } from '@/lib/tms';

export const maxDuration = 60;

/** Creates one fresh test failure in the sandbox and starts a chat about it. */
export async function POST(req: Request) {
  const key = process.env.TMS_API_KEY;
  if (!key) return fail(503, 'The TMS key is not set up');
  const b = await bodyOf(req);
  if (!Object.hasOwn(REASONS, String(b.reason))) return fail(400, 'Choose a reason');
  if (!(await allow(`try:${ipOf(req)}`, 12, 60)) || !(await allow('try:all', 60, 60))) return fail(429, 'Many people are trying this right now. Please come back in an hour.');
  after(tickIfDue); // visitors also keep the background work moving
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
