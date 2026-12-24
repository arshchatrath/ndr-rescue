import { opsPage } from '@/lib/auth';
import { LANGUAGES, REASONS, SOURCES, STATUSES } from '@/lib/desk';
import { Nav } from '../nav';
import { Board } from './board';

export const dynamic = 'force-dynamic';
export default async function Desk() {
  await opsPage();
  return <main className="wrap"><Nav at="/desk" /><Board labels={{ statuses: STATUSES, reasons: REASONS, languages: LANGUAGES, sources: SOURCES }} /></main>;
}
