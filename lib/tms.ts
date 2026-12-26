import { one, q } from './db.ts';
import { decrypt, encrypt, hash } from './crypto.ts';

export const tmsUrl = () => process.env.TMS_URL ?? 'https://d2fx6o52qv8n2b.cloudfront.net';
// The TMS allows 30 calls a minute. We stop at 28, and background work stops at 14 so customers always go first.
const LIMIT = Number(process.env.TMS_RATE_LIMIT ?? 28);
const BACKGROUND_LIMIT = Math.ceil(LIMIT / 2);
const CALL_TIMEOUT_MS = 8_000;

/** The TMS understood us and said no (4xx). Retrying will not help. */
export class TmsRejected extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(`TMS ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}
/** We ran out of time. A write may or may not have happened. */
export class TmsUnavailable extends Error {}

export interface ShipmentView {
  awb: string;
  status: string;
  next_attempt: { date: string; slot: string } | null;
  address: Record<string, string>;
  payment_mode: string;
  payment_link?: string | null;
  opted_out: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function tenantFor(apiKey: string, label: 'live' | 'eval' | 'sim') {
  const id = hash(apiKey);
  await q('insert into tenants (id, label, key_enc) values ($1, $2, $3) on conflict (id) do nothing', [id, label, encrypt(apiKey)]);
  return id;
}

export interface CallOptions {
  background?: boolean;
  deadlineMs?: number;
  onRetry?: (note: string) => Promise<unknown>;
  /** The drill on /try: throw away this many good answers to a write, as a broken network would. */
  loseReplies?: number;
}

export class Tms {
  tenantId: string;
  opts: CallOptions;
  /** How many times a write left this server. */
  sent = 0;
  constructor(tenantId: string, opts: CallOptions = {}) {
    this.tenantId = tenantId;
    this.opts = opts;
  }

  /** Atomic sliding window: the row lock makes it correct across servers. */
  private async takeSlot() {
    const got = await one(
      `update tenants set hits = array(select h from unnest(hits) h where h > clock_timestamp() - interval '61 seconds') || clock_timestamp()
       where id = $1 and (blocked_until is null or blocked_until < clock_timestamp())
         and (select count(*) from unnest(hits) h where h > clock_timestamp() - interval '61 seconds') < $2
       returning key_enc`,
      [this.tenantId, this.opts.background ? BACKGROUND_LIMIT : LIMIT],
    );
    return got && decrypt(got.key_enc);
  }

  async call(method: 'GET' | 'POST', path: string, body?: unknown, idemKey?: string): Promise<any> {
    if (method === 'POST' && !idemKey) throw new Error('Every TMS write needs an idempotency key');
    const deadline = Date.now() + (this.opts.deadlineMs ?? 75_000);
    for (let failures = 0; Date.now() < deadline; ) {
      const key = await this.takeSlot();
      if (!key) {
        await sleep(500);
        continue;
      }
      let res: Response | undefined;
      if (idemKey) this.sent++;
      try {
        res = await fetch(tmsUrl() + path, {
          method,
          headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(idemKey ? { 'idempotency-key': idemKey } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
        });
        if (res.ok && !(idemKey && this.opts.loseReplies)) return await res.json();
      } catch {
        res = undefined; // timeout, dropped connection or a half-sent body: all mean "we do not know"
      }
      if (res?.ok) {
        this.opts.loseReplies!--;
        await this.opts.onRetry?.('Drill: the TMS saved it, and we threw its answer away');
        res = undefined;
      }
      if (res?.status === 429) {
        const wait = Math.min(Number(res.headers.get('retry-after')) || 5, 60);
        await q(`update tenants set blocked_until = clock_timestamp() + $2 * interval '1 second' where id = $1`, [this.tenantId, wait]);
        await this.opts.onRetry?.(`TMS rate limit reached, waiting ${wait}s`);
        continue;
      }
      if (res && res.status < 500) {
        const err = await res.json().catch(() => null);
        throw new TmsRejected(res.status, err?.error?.code ?? 'UNKNOWN');
      }
      failures++;
      await this.opts.onRetry?.(`${res ? `TMS error ${res.status}` : 'TMS response lost'}, retry ${failures}${idemKey ? ' with the same key' : ''}`);
      await sleep(Math.min(300 * 2 ** failures, 4_000) * (0.5 + Math.random() / 2));
    }
    throw new TmsUnavailable(`No answer from TMS for ${method}`);
  }

  ndrPage = (page: number) => this.call('GET', `/v1/ndr?status=open&page=${page}&per_page=50`);
  ndr = async (awb: string) => (await this.call('GET', `/v1/ndr?awb=${encodeURIComponent(awb)}`)).data?.[0];
  shipment = (awb: string): Promise<ShipmentView> => this.call('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
  pincode = (pin: string): Promise<{ valid: boolean; serviceable: boolean }> => this.call('GET', `/v1/pincodes/${encodeURIComponent(pin)}`);
}
