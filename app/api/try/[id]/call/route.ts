import { allow, fail } from '@/lib/auth';
import { answer, hangUp, ring, takeTurn } from '@/lib/call';
import { one } from '@/lib/db';
import { conversationDetail } from '@/lib/desk';
import { voiceOn } from '@/lib/voice';

export const maxDuration = 120;
const MAX_BYTES = 1_000_000; // 30 seconds of 16 kHz audio

/** JSON {do: ring | answer | hangup}, or a WAV recording of one spoken turn. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!voiceOn()) return fail(503, 'Calls are switched off');
  if (!(await one(`select 1 as x from conversations where id = $1 and source = 'try'`, [id]))) return fail(404, 'No such chat');

  let spoken = null;
  if (req.headers.get('content-type')?.startsWith('audio/')) {
    if (Number(req.headers.get('content-length') ?? MAX_BYTES + 1) > MAX_BYTES) return fail(413, 'That was too long. Keep it under 30 seconds.');
    if (!(await allow(`voice:${id}`, 30, 60)) || !(await allow('voice:all', 600, 1440))) return fail(429, 'The call has reached its limit. You can carry on in writing.');
    const audio = await req.arrayBuffer();
    if (audio.byteLength > MAX_BYTES) return fail(413, 'That was too long. Keep it under 30 seconds.');
    spoken = await takeTurn(id, new Blob([audio], { type: 'audio/wav' }), audio.byteLength / 32_000);
    if (!spoken) return fail(409, 'The call has ended');
  } else {
    const b = await req.json().catch(() => ({}));
    if (b.do === 'ring') {
      if (!(await allow(`ring:${id}`, 5, 60))) return fail(429, 'Enough calls for one chat. Start a new one.');
      if (!(await ring(id, 'Asked for a call'))) return fail(409, 'We cannot call about this parcel any more');
    } else if (b.do === 'answer') {
      spoken = await answer(id);
      if (!spoken) return fail(409, 'The caller has hung up');
    } else if (b.do === 'hangup') await hangUp(id);
    else return fail(400, 'Unknown action');
  }
  return Response.json({ spoken, chat: await conversationDetail(id, false) });
}
