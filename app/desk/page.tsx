import { opsPage } from '@/lib/auth';
import { LANGUAGES, REASONS, SOURCES, STATUSES } from '@/lib/desk';
import { Nav } from '../nav';
import { Board } from './board';

export const metadata = { title: 'Desk' };
export const dynamic = 'force-dynamic';
export default async function Desk() {
  await opsPage();
  return <><Nav at="/desk" ops /><main id="main" className="wrap"><Board labels={{ statuses: STATUSES, reasons: REASONS, languages: LANGUAGES, sources: SOURCES }} /></main></>;
}
