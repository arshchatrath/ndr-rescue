import { REPLIES, type ReplyKey } from '@/lib/replies';
import { Nav } from '../nav';
import { Try } from './chat';

export const metadata = { title: 'Try as a customer' };
const OPEN: Record<string, ReplyKey> = { CUSTOMER_NOT_REACHABLE: 'open_unreachable', ADDRESS_ISSUE: 'open_address', COD_NOT_READY: 'open_cod', CUSTOMER_REFUSED: 'open_refused', FUTURE_DELIVERY_REQUESTED: 'open_future' };

export default async function Page({ searchParams }: { searchParams: Promise<{ reason?: string; chat?: string }> }) {
  const { reason = '', chat } = await searchParams;
  return <><Nav at="/try" /><Try resume={typeof chat === 'string' && /^[\w-]{36}$/.test(chat) ? chat : undefined} first={Object.hasOwn(OPEN, reason) ? reason : 'CUSTOMER_NOT_REACHABLE'} opening={Object.fromEntries(Object.entries(OPEN).map(([k, key]) => [k, REPLIES[key]]))} /></>;
}
