import { createHmac } from 'node:crypto';
import type { Env } from '../src/index';

export const CLIENT_SECRET = 'test-client-secret';
export const ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
export const USER_KEY = 'sc_live_testkey_123456';
export const INSTALL = 'a8e5d37a-696c-4c54-adb5-b3f28d64c7de';

// Real-looking Solana addresses (not in the ignore list).
export const MINT = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr';
export const WALLET = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

export class MemoryKV {
  readonly data = new Map<string, string>();
  async get(key: string, type?: 'json' | 'text') {
    const v = this.data.get(key);
    if (v === undefined) return null;
    return type === 'json' ? JSON.parse(v) : v;
  }
  async put(key: string, value: string) {
    this.data.set(key, value);
  }
  async delete(key: string) {
    this.data.delete(key);
  }
}

export function makeEnv(kv = new MemoryKV()): Env & { STORE: MemoryKV } {
  return {
    STORE: kv as unknown as KVNamespace & MemoryKV,
    SENTRY_CLIENT_ID: 'test-client-id',
    SENTRY_CLIENT_SECRET: CLIENT_SECRET,
    ENCRYPTION_KEY,
    PUBLIC_URL: 'https://worker.test',
    SENTRY_URL: 'https://sentry.io',
    STALKCHAIN_BASE_URL: 'https://data.stalkchain.com',
  } as Env & { STORE: MemoryKV };
}

export function makeCtx() {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => void pending.push(p),
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;
  return { ctx, settle: () => Promise.all(pending) };
}

export const sign = (body: string, secret = CLIENT_SECRET) => createHmac('sha256', secret).update(body).digest('hex');

export function signedRequest(path: string, payload: unknown, header: 'sentry-hook-signature' | 'sentry-app-signature', extra: Record<string, string> = {}, secret = CLIENT_SECRET) {
  const body = JSON.stringify(payload);
  return new Request(`https://worker.test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [header]: sign(body, secret), ...extra },
    body,
  });
}

export interface Recorded {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

type Route = (req: Recorded) => { status?: number; body: unknown } | undefined;

/** A fetch that records every call and answers from the first route that returns something. */
export function mockFetch(routes: Route[]) {
  const calls: Recorded[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const headers = Object.fromEntries(Object.entries((init?.headers as Record<string, string>) ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    let body: unknown = init?.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* keep text */
      }
    }
    const rec: Recorded = { method: init?.method ?? 'GET', url, headers, body };
    calls.push(rec);
    for (const r of routes) {
      const res = r(rec);
      if (res) return new Response(JSON.stringify(res.body), { status: res.status ?? 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ error: { code: 'unmocked', message: `unmocked ${rec.method} ${url}` } }), { status: 599 });
  }) as typeof fetch;
  return { fetch: fn, calls };
}

export const tool = (name: string, data: unknown, notes: string[] = []) => (r: Recorded) =>
  r.url === `https://data.stalkchain.com/api/v1/tools/${name}` ? { body: { data, notes, credits: { charged: 250, remaining: 10_000 }, meta: { tool: name, generatedAt: '2026-12-17T00:00:00Z', durationMs: 5 } } } : undefined;

/** A risky token: freeze authority live, rugged, thin liquidity. */
export const RISKY_ONCHAIN = {
  mint: MINT,
  name: 'Rug Coin',
  symbol: 'RUG',
  holdersTotal: 412,
  mintAuthorityActive: false,
  freezeAuthorityActive: true,
  createdAt: '2026-12-16T12:00:00Z',
  priceUsd: 0.00001,
  marketCapUsd: 9_000,
  liquidityUsd: 1_800,
  concentration: { top10Percent: 71.2, devPercent: 4 },
  risk: { score: 82, rugged: true, verified: false, flags: [{ name: 'Low liquidity', level: 'danger', description: 'Pool under $5K' }] },
};
export const RISKY_QUALITY = { token: MINT, symbol: 'RUG', verified: false, organicScore: 3, organicVolumeShare: { '24h': 8.4 }, audit: { freezeAuthorityDisabled: false, mintAuthorityDisabled: true } };
export const RISKY_LIQUIDITY = {
  token: MINT,
  quoted: true,
  depth: [{ withinPercent: 5, buyUsd: null, buyBound: 'below', sellUsd: null, sellBound: 'below' }],
  sells: [{ usd: 1000, priceImpactPercent: 23.5, venues: ['Raydium'] }],
  poolSizeTotalUsd: 1_800,
};
export const FUNDING = { checked: 1, sharedFunders: [], wallets: [{ wallet: WALLET, firstSeen: '2026-12-17T10:00:00Z', fundedBy: 'HopWa11etxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', fundedSol: 1.5, funderKind: 'hop', root: 'RootWa11etxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', reached: true }] };
