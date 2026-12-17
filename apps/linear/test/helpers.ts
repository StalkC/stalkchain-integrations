import { createHmac } from 'node:crypto';
import { vi } from 'vitest';
import type { Deps } from '../src/deps';
import type { Env, FetchLike } from '../src/env';
import type { LinearOps } from '../src/linear';
import { StalkChain } from '../src/stalkchain';
import { Store, type OrgRecord } from '../src/store';

/** In-memory stand-in for a Workers KV namespace (get/put/delete/list, TTL ignored). */
export class MemoryKV {
  data = new Map<string, string>();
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
  async list({ prefix = '' }: { prefix?: string; cursor?: string } = {}) {
    const keys = [...this.data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name }));
    return { keys, list_complete: true, cursor: '' };
  }
}

export const WEBHOOK_SECRET = 'lin_wh_test_secret';

export function makeEnv(): Env {
  return {
    STORE: new MemoryKV() as unknown as KVNamespace,
    PUBLIC_URL: 'https://linear.example.workers.dev',
    STALKCHAIN_BASE_URL: 'https://data.stalkchain.com',
    LINEAR_CLIENT_ID: 'client-id',
    LINEAR_CLIENT_SECRET: 'client-secret',
    LINEAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    SESSION_SECRET: 'session-secret',
  };
}

export function fakeLinear() {
  const calls = {
    issues: [] as { teamId: string; title: string; description: string; labelIds: string[] }[],
    comments: [] as { issueId: string; body: string }[],
    attachments: [] as Parameters<LinearOps['createAttachment']>[0][],
    labels: [] as string[],
  };
  const ops: LinearOps = {
    viewer: async () => ({ id: 'app-user', orgId: 'org-1', orgName: 'Acme Research' }),
    teams: async () => [
      { id: 'team-1', name: 'Research', key: 'RES' },
      { id: 'team-2', name: 'Trading', key: 'TRD' },
    ],
    ensureLabel: async (teamId) => {
      calls.labels.push(teamId);
      return 'label-1';
    },
    createIssue: async (input) => {
      calls.issues.push(input);
      return { id: `issue-${calls.issues.length}` };
    },
    createComment: async (issueId, body) => {
      calls.comments.push({ issueId, body });
    },
    createAttachment: async (input) => {
      calls.attachments.push(input);
    },
  };
  return { ops, calls };
}

export interface ScCall {
  url: string;
  tool: string;
  body: unknown;
  headers: Record<string, string>;
}

/** Mock StalkChain + Linear OAuth HTTP. `tools` maps tool name to the JSON body to return. */
export function mockFetch(tools: Record<string, unknown | ((args: unknown) => unknown)> = {}, extra?: (url: string, init?: RequestInit) => Response | undefined) {
  const calls: ScCall[] = [];
  const fn = vi.fn<FetchLike>(async (url, init) => {
    const custom = extra?.(url, init);
    if (custom) return custom;
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const m = url.match(/\/api\/v1\/tools\/([a-z0-9_]+)$/);
    if (m) {
      const tool = m[1]!;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, tool, body, headers });
      const out = tools[tool];
      if (out === undefined) return Response.json({ error: { code: 'not_mocked', message: tool } }, { status: 500 });
      return Response.json(typeof out === 'function' ? (out as (a: unknown) => unknown)(body) : out);
    }
    if (url.endsWith('/api/v1/me')) {
      calls.push({ url, tool: 'me', body: undefined, headers });
      return headers.authorization === 'Bearer sc_validkey123'
        ? Response.json({ data: { credits: 1000 } })
        : Response.json({ error: { code: 'unauthorized', message: 'bad key' } }, { status: 401 });
    }
    return new Response('unexpected ' + url, { status: 599 });
  });
  return { fn, calls };
}

export function makeDeps(env: Env, linear: LinearOps, f: FetchLike): Deps {
  return {
    env,
    store: new Store(env),
    fetch: f,
    linear: () => linear,
    stalkchain: (key) => new StalkChain(key, f, env.STALKCHAIN_BASE_URL),
  };
}

export async function seedOrg(deps: Deps, patch: Partial<OrgRecord> = {}, apiKey: string | null = 'sc_orgkey_abc123'): Promise<OrgRecord> {
  const org: OrgRecord = {
    orgId: 'org-1',
    orgName: 'Acme Research',
    accessToken: 'lin_access',
    refreshToken: 'lin_refresh',
    expiresAt: Date.now() + 20 * 60 * 60 * 1000,
    appUserId: 'app-user',
    teamId: 'team-1',
    teamName: 'Research',
    enrich: true,
    feed: { enabled: false },
    ingestToken: 'ingest-token-xyz',
    installedAt: '2026-12-01T00:00:00.000Z',
    alertsSince: '2026-11-01T00:00:00.000Z',
    ...patch,
  };
  if (apiKey) await deps.store.setStalkchainKey(org, apiKey);
  await deps.store.putOrg(org);
  return org;
}

export function sign(body: string, secret = WEBHOOK_SECRET): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

export function linearWebhookRequest(payload: Record<string, unknown>, opts: { signature?: string | null; delivery?: string; body?: string } = {}): Request {
  const body = opts.body ?? JSON.stringify(payload);
  const headers: Record<string, string> = { 'content-type': 'application/json', 'linear-event': String(payload.type ?? '') };
  const sig = opts.signature === undefined ? sign(body) : opts.signature;
  if (sig !== null) headers['linear-signature'] = sig;
  if (opts.delivery) headers['linear-delivery'] = opts.delivery;
  return new Request('https://linear.example.workers.dev/webhooks/linear', { method: 'POST', headers, body });
}

/** Collects waitUntil promises so tests can await background work. */
export function makeCtx() {
  const pending: Promise<unknown>[] = [];
  return { ctx: { waitUntil: (p: Promise<unknown>) => void pending.push(p) }, flush: () => Promise.all(pending) };
}

export const MINT = 'nxPqZ4F7ux8Vph5NFu25rEP6Kx9Gr1U6Fmj36Rjpump';

/** Shape returned by the real stalkchain_alert_list (captured 2026-12-17). */
export const ALERT_LIST = {
  data: {
    count: 2,
    active: 1,
    alerts: [
      {
        id: '6a440c61-0d19-45c7-92f3-52d51a5117b1',
        kind: 'smart_money_buy',
        token: MINT,
        chain: 'solana',
        symbol: 'DACITY',
        priceUsd: null,
        minTraders: 3,
        channel: 'email',
        status: 'fired',
        note: 'ping when 3+ tracked FOMO traders buy Dacity',
        createdAt: '2026-10-20T03:17:30.022Z',
        firedAt: '2026-11-10T23:55:08.052Z',
        firedDetail: '3 tracked traders bought $DACITY in the last 15 minutes.',
      },
      { id: 'b2', kind: 'price_above', token: MINT, chain: 'solana', priceUsd: 0.05, status: 'active', firedAt: null },
    ],
  },
  credits: { charged: 0, remaining: 5000 },
  meta: { tool: 'stalkchain_alert_list', generatedAt: '2026-12-17T00:00:00Z', durationMs: 12 },
};
