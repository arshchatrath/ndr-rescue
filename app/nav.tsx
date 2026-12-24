const LINKS = [['/desk', 'Live desk'], ['/metrics', 'Metrics'], ['/brands', 'Brands'], ['/try', 'Try as a customer']];

export function Nav({ at }: { at: string }) {
  return (
    <nav className="nav" aria-label="Main">
      <b>NDR Rescue</b>
      {LINKS.map(([href, name]) => <a key={href} href={href} aria-current={at === href ? 'page' : undefined}>{name}</a>)}
      <form action="/api/logout" method="post"><button>Sign out</button></form>
    </nav>
  );
}
