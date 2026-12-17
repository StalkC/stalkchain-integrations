import type { FetchLike } from '../frontend/core/stalkchain';

export interface Seen {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fetch stub: `respond` maps each request to [status, body, headers?]. Records every request. */
export function mockFetch(respond: (req: Seen) => [number, unknown, Record<string, string>?]): { fetch: FetchLike; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetch: FetchLike = async (url, init) => {
    const req: Seen = {
      url,
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    seen.push(req);
    const [status, body, headers] = respond(req);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...(headers ?? {}) } });
  };
  return { fetch, seen };
}

/** Deterministic, valid-looking Solana mints (base58, 44 chars). */
export function mint(i: number): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let s = '';
  let n = i + 1;
  for (let k = 0; k < 6; k++) {
    s += alphabet[n % 58];
    n = Math.floor(n / 58) + 7;
  }
  return s.padEnd(44, 'p');
}
