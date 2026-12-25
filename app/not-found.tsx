import { Nav } from './nav';

export const metadata = { title: 'Page not found' };
export default function NotFound() {
  return <><Nav at="" /><main id="main" className="wrap"><h1>There is no page at this address</h1><p className="muted">The link may be old, or a letter may be missing.</p><div className="row"><a className="btn go" href="/">Go to the home page</a><a className="btn quiet" href="/desk">Open the desk</a></div></main></>;
}
