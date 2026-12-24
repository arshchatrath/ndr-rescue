// Local stand-in for the Dellivery TMS sandbox, so tests never touch the real one.
// Mirrors behaviour seen on the live sandbox on 24 Dec 2026.
import http from 'node:http';

const SLOTS = ['morning', 'afternoon', 'evening'];
const DAY = 864e5;

export async function startFakeTms({ now = () => new Date(), limit = 30, port = 0 } = {}) {
  const ships = new Map(), idem = new Map(), hits = [];
  const faults = []; // queue of 'error' (500, nothing written), 'lost' (written, then 500), 'drop' (written, socket closed)
  const stats = { calls: 0, writes: [] };
  const istDay = (t) => new Date(+t + 5.5 * 36e5).toISOString().slice(0, 10);

  function add(ndr) {
    const s = { ndr, status: 'NDR', payment_mode: 'COD', payment_link: null, address: { ...ndr.address }, next_attempt: null, opted_out: false,
      timeline: [{ at: ndr.attempted_at, event: 'DELIVERY_FAILED', detail: ndr.reason_code }] };
    ships.set(ndr.awb, s);
    return s;
  }
  const view = (s) => ({ awb: s.ndr.awb, status: s.status, next_attempt: s.next_attempt, address: s.address,
    payment_mode: s.payment_mode, payment_link: s.payment_link, opted_out: s.opted_out });
  const err = (status, code, message) => ({ status, body: { error: { code, message } } });

  function write(s, action, b) {
    if (s.opted_out && action !== 'opt-out') return err(409, 'OPTED_OUT', 'Customer opted out of messages');
    let event, detail = '';
    if (action === 'reattempt') {
      const today = Date.parse(istDay(now())), d = Date.parse(b.date);
      if (!SLOTS.includes(b.slot) || Number.isNaN(d)) return err(422, 'INVALID', 'Bad date or slot');
      if (d < today || d > today + 3 * DAY) return err(422, 'DATE_RANGE', 'Today to 3 days ahead');
      if (new Date(d).getUTCDay() === 0) return err(422, 'SUNDAY', 'No deliveries on Sunday');
      s.status = event = 'REATTEMPT_SCHEDULED';
      s.next_attempt = { date: b.date, slot: b.slot };
      detail = `${b.date} ${b.slot}`;
    } else if (action === 'address') {
      if (!pin(b.pincode).serviceable) return err(422, 'NOT_SERVICEABLE', 'We do not deliver to this pincode');
      s.address = { ...s.address, ...b };
      event = 'ADDRESS_UPDATED';
    } else if (action === 'payment-mode') {
      s.payment_mode = 'PREPAID_PENDING';
      s.payment_link = `https://pay.dellivery.example/${s.ndr.awb}`;
      event = 'PAYMENT_LINK_SENT';
    } else if (action === 'rto') {
      s.status = event = 'RTO_CONFIRMED';
      detail = b.reason ?? '';
    } else if (action === 'opt-out') {
      s.opted_out = true;
      event = 'CUSTOMER_OPTED_OUT';
    } else return err(404, 'NOT_FOUND', 'No such route');
    s.timeline.push({ at: now().toISOString(), event, detail });
    stats.writes.push({ awb: s.ndr.awb, action, body: b });
    return { status: 200, body: view(s) };
  }
  const pin = (p) => ({ pincode: p, valid: /^[1-9]\d{5}$/.test(p), serviceable: /^[1-8]\d{5}$/.test(p) });

  function route(method, url, body, key) {
    const p = url.pathname.split('/').filter(Boolean);
    if (p[1] === 'pincodes') return { status: 200, body: pin(p[2]) };
    if (p[1] === 'sandbox') {
      const n = 1000 + ships.size;
      const s = add({ ndr_id: `NDRS${n}`, awb: `DLVS${n}`, brand: 'Wakefit', reason_code: body.reason_code, courier_remark: 'Phone switched off, no answer at door', attempt_no: 1, attempted_at: now().toISOString(),
        payment_mode: 'COD', cod_amount: 399, customer: { name: body.customer_name, phone: '9000000000', preferred_language: body.language }, address: { line1: '1, Test Lane', city: 'Mumbai', pincode: '400013' }, items: [{ sku: 'S', name: 'Kurta', qty: 1 }] });
      return { status: 201, body: s.ndr };
    }
    if (p[1] === 'ndr') {
      const awb = url.searchParams.get('awb'), per = Number(url.searchParams.get('per_page') ?? 50), page = Number(url.searchParams.get('page') ?? 1);
      const all = [...ships.values()].filter((s) => !awb || s.ndr.awb === awb).map((s) => ({ ...s.ndr, status: 'open' }));
      return { status: 200, body: { data: all.slice((page - 1) * per, page * per), page, per_page: per, total: all.length, next_page: page * per < all.length ? page + 1 : null } };
    }
    const s = ships.get(p[2]);
    if (!s) return err(404, 'NOT_FOUND', 'No such shipment');
    if (method === 'GET') return { status: 200, body: { ...view(s), timeline: s.timeline } };
    if (key && idem.has(key)) return idem.get(key);
    const r = write(s, p[3], body);
    if (key && r.status === 200) idem.set(key, r);
    return r;
  }

  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    stats.calls++;
    const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
    const t = Date.now();
    while (hits.length && hits[0] <= t - 60_000) hits.shift();
    if (hits.length >= limit) return send(429, { error: { code: 'RATE_LIMITED', message: 'Too many requests' } }, { 'retry-after': '1' });
    hits.push(t);
    const fault = faults.shift();
    if (fault === 'error') return send(500, { error: { code: 'INTERNAL', message: 'Upstream timeout' } });
    const r = route(req.method, new URL(req.url, 'http://x'), raw ? JSON.parse(raw) : {}, req.headers['idempotency-key']);
    if (fault === 'lost') return send(500, { error: { code: 'INTERNAL', message: 'Upstream timeout' } });
    if (fault === 'drop') return req.socket.destroy();
    send(r.status, r.body);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, add, ships, faults, stats, close: () => server.close() };
}
