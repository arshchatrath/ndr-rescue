import { opsPage } from '@/lib/auth';
import { LANGUAGES, REASONS, SOURCES, STATUSES } from '@/lib/desk';
import { Nav } from '../../nav';
import { Conversation } from './conversation';

export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await opsPage();
  return <main className="wrap"><Nav at="" /><Conversation id={(await params).id} labels={{ statuses: STATUSES, reasons: REASONS, languages: LANGUAGES, sources: SOURCES }} /></main>;
}
