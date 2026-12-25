import { opsPage } from '@/lib/auth';
import { LANGUAGES, REASONS, SOURCES, STATUSES } from '@/lib/desk';
import { Nav } from '../nav';
import { Board } from './board';

export const metadata = { title: 'Desk' };
export const dynamic = 'force-dynamic';
export default async function Desk({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await opsPage();
  const p = await searchParams, first = Object.fromEntries(['status', 'reason', 'brand', 'language', 'source', 'q'].map((k) => [k, String(p[k] ?? '')]));
  return <><Nav at="/desk" ops /><main id="main" className="wrap"><Board first={{ ...first, page: Math.max(1, Number(p.page) || 1) }} labels={{ statuses: STATUSES, reasons: REASONS, languages: LANGUAGES, sources: SOURCES }} /></main></>;
}
