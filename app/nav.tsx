const LINKS = [['/desk', 'Live desk'], ['/metrics', 'Metrics'], ['/brands', 'Brands'], ['/try', 'Try as a customer']];

// Metrics, Brands and Sign out show only on the pages behind the login.
export function Nav({ at, ops = false }: { at: string; ops?: boolean }) {
  return (
    <header className={`nav${ops ? ' ops' : ''}`}><nav className="wrap" aria-label="Main">
      <a className="brand" href="/"><svg width="26" height="26" viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="8" fill="#f4b63f" /><path d="M9 16.5l4.5 4.5L23 11" fill="none" stroke="#06352b" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>NDR Rescue</a>
      {LINKS.filter(([href]) => ops || href === '/try' || href === '/desk').map(([href, name]) => <a key={href} href={href} aria-current={at === href ? 'page' : undefined}>{name}</a>)}
      {ops && <form action="/api/logout" method="post"><button>Sign out</button></form>}
    </nav></header>
  );
}
