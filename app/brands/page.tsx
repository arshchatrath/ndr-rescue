import { opsPage } from '@/lib/auth';
import { q } from '@/lib/db';
import { Nav } from '../nav';
import { BrandForm } from './form';

export const dynamic = 'force-dynamic';
export default async function Brands() {
  await opsPage();
  const rows = await q(`select b.brand, coalesce(c.tone, 'friendly') as tone, coalesce(c.actions, '{reattempt,address,prepaid,rto}') as actions, coalesce(c.languages, '{en,hi,hinglish,ta}') as languages
    from (select distinct brand from shipments) b left join brand_config c using (brand) order by 1`);
  return (
    <main className="wrap"><Nav at="/brands" />
      <div><h1>Brands</h1><p className="muted">What the bot may do for each brand. Anything switched off goes to a person on the desk.</p></div>
      <div className="split" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' }}>{rows.map((r) => <BrandForm key={r.brand} row={r as any} />)}</div>
      {!rows.length && <p className="muted">Brands appear here after the first TMS sync.</p>}
    </main>
  );
}
