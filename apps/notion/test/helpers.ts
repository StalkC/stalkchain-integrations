import { vi } from 'vitest';
import { seal, type Env, type Installation } from '../src/store';

/** In-memory stand-in for a Workers KV namespace (the subset the app uses). */
export class MemoryKV {
  map = new Map<string, string>();
  async get(key: string, type?: 'json' | 'text') {
    const v = this.map.get(key);
    if (v === undefined) return null;
    return type === 'json' ? JSON.parse(v) : v;
  }
  async put(key: string, value: string) {
    this.map.set(key, value);
  }
  async delete(key: string) {
    this.map.delete(key);
  }
  async list({ prefix = '' }: { prefix?: string; cursor?: string } = {}) {
    const keys = [...this.map.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name }));
    return { keys, list_complete: true, cursor: '' };
  }
}

export const TEST_KEY = Buffer.alloc(32, 7).toString('base64');

export function makeEnv(): Env & { INSTALLS: MemoryKV & KVNamespace } {
  return {
    INSTALLS: new MemoryKV() as unknown as MemoryKV & KVNamespace,
    NOTION_CLIENT_ID: 'client-id',
    NOTION_CLIENT_SECRET: 'client-secret',
    ENCRYPTION_KEY: TEST_KEY,
    PUBLIC_URL: 'https://notion.example.com',
    STALKCHAIN_BASE_URL: 'https://data.stalkchain.com',
  };
}

export async function makeInstallation(env: Env, over: Partial<Installation> = {}): Promise<Installation> {
  const inst: Installation = {
    workspaceId: 'ws-1',
    workspaceName: 'Acme',
    botId: 'bot-1',
    notionTokenEnc: await seal(env, 'ntn_access'),
    notionRefreshEnc: await seal(env, 'ntn_refresh'),
    stalkchainKeyEnc: await seal(env, 'sc_testkey1234'),
    stalkchainKeyHint: '1234',
    parentPageId: '11111111-1111-1111-1111-111111111111',
    watchlistDatabaseId: 'db-w',
    watchlistDataSourceId: 'ds-w',
    reportsDatabaseId: 'db-r',
    reportsDataSourceId: 'ds-r',
    refreshHours: 24,
    lastFullRefresh: null,
    installedAt: '2026-12-01T00:00:00.000Z',
    ...over,
  };
  await env.INSTALLS.put(`ws:${inst.workspaceId}`, JSON.stringify(inst));
  return inst;
}

export interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

type Handler = (call: Call) => unknown | Response | Promise<unknown | Response>;

/**
 * Stubs global fetch. `routes` maps "METHOD path" (path without query) to a JSON body or a Response.
 * Every request is recorded; an unrouted request fails the test loudly.
 */
export function mockFetch(routes: Record<string, Handler | unknown>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    let body: unknown = init?.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* keep raw */
      }
    }
    const call = { method, url, headers, body };
    calls.push(call);
    const exact = `${method} ${new URL(url).pathname}`;
    // "PATCH /v1/pages/*" matches any page id; "*" matches one path segment.
    const key =
      exact in routes
        ? exact
        : Object.keys(routes).find((k) => new RegExp(`^${k.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')}$`).test(exact));
    if (!key) throw new Error(`Unexpected fetch: ${exact}`);
    const route = routes[key];
    const out = typeof route === 'function' ? await (route as Handler)(call) : route;
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const toolOk = (data: unknown, charged = 1000) => ({
  data,
  credits: { charged, remaining: 100000 },
  meta: { tool: 't', generatedAt: '2026-12-17T00:00:00Z', durationMs: 5 },
});

export function notionRow(id: string, props: { name?: string; address?: string; type?: string; chain?: string }) {
  return {
    object: 'page',
    id,
    properties: {
      Name: { type: 'title', title: props.name ? [{ plain_text: props.name }] : [] },
      Address: { type: 'rich_text', rich_text: props.address ? [{ plain_text: props.address }] : [] },
      Type: { type: 'select', select: props.type ? { name: props.type } : null },
      Chain: { type: 'select', select: props.chain ? { name: props.chain } : null },
    },
  };
}

export const listOf = (results: unknown[]) => ({ object: 'list', results, has_more: false, next_cursor: null });
