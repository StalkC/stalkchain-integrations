import { vi } from 'vitest';
import type { Env } from '../src/env';
import { hmacSha256Hex } from '../src/signature';

export const SECRET = 'test_client_secret';
export const ORIGIN = 'https://asana-app.example.com';
export const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
export const EVM = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

/** In-memory KVNamespace with the subset of the API the app uses. */
export class MemoryKV {
  readonly data = new Map<string, string>();
  readonly ttls = new Map<string, number | undefined>();
  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }
  async put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> {
    this.data.set(key, value);
    this.ttls.set(key, opts?.expirationTtl);
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
}

export function makeEnv(): Env & { STORE: MemoryKV & KVNamespace } {
  const raw = new Uint8Array(32).fill(7);
  return {
    STORE: new MemoryKV() as MemoryKV & KVNamespace,
    APP_ORIGIN: ORIGIN,
    STALKCHAIN_BASE_URL: 'https://data.stalkchain.com',
    ASANA_CLIENT_ID: '1200000000000001',
    ASANA_CLIENT_SECRET: SECRET,
    ENCRYPTION_KEY: btoa(String.fromCharCode(...raw)),
  };
}

export const future = () => new Date(Date.now() + 60_000).toISOString();

/** A GET app-component request signed like Asana signs it (HMAC of the raw query string). */
export async function signedGet(path: string, params: Record<string, string>, secret = SECRET): Promise<Request> {
  const qs = new URLSearchParams({ expires_at: future(), ...params }).toString();
  return new Request(`${ORIGIN}${path}?${qs}`, {
    headers: { 'x-asana-request-signature': await hmacSha256Hex(secret, qs) },
  });
}

/** A POST app-component request: body `{ data: "<json>" }`, signature over the data string. */
export async function signedPost(path: string, payload: Record<string, unknown>, secret = SECRET): Promise<Request> {
  const data = JSON.stringify({ expires_at: future(), ...payload });
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-asana-request-signature': await hmacSha256Hex(secret, data) },
    body: JSON.stringify({ data }),
  });
}

export interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

type Route = (call: Call) => Response | Promise<Response> | undefined;

/**
 * Replace global fetch. Routes answer known URLs; anything else fails the test,
 * so no test can reach the real StalkChain or Asana APIs (and spend credits).
 */
export function mockFetch(route: Route) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let body: unknown = init?.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* keep text */
      }
    } else if (body instanceof URLSearchParams) {
      body = Object.fromEntries(body.entries());
    } else if (body instanceof FormData) {
      body = Object.fromEntries([...body.entries()].map(([k, v]) => [k, String(v)]));
    }
    const call: Call = { url, method: init?.method ?? 'GET', headers: new Headers(init?.headers), body };
    calls.push(call);
    const res = await route(call);
    if (!res) throw new Error(`Unexpected fetch in test: ${call.method} ${url}`);
    return res;
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export function toolResult(data: unknown): Response {
  return jsonResponse({ data, credits: { charged: 250, remaining: 9750 }, meta: { tool: 'x', generatedAt: '2026-12-17T00:00:00Z', durationMs: 5 } });
}
