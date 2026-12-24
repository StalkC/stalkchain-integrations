// Minimal StalkChain Data REST client, vendored from packages/cli/src/sdk.ts
// (this app is a standalone package and runs on Workers, so it carries its own copy).
export const DEFAULT_BASE_URL = 'https://data.stalkchain.com';

/**
 * The only tools this app can call. All are read-only lookups: trading, wallet (`agent_*`) and
 * alert-writing tools are left out on purpose, so no code path or user input can reach them.
 */
export const TOOLS = [
  'stalkchain_token_quality',
  'stalkchain_token_info',
  'stalkchain_wallet_portfolio',
  'stalkchain_fomo_trader_report',
  'stalkchain_fomo_leaderboard',
  'stalkchain_fomo_multi_trader_entries',
] as const;
export type Tool = (typeof TOOLS)[number];

/** Workers cancel background work 30 s after the response, so give up while an error can still be shown. */
const TIMEOUT_MS = 25_000;

/** Every tool answers `{ data, notes, credits: { charged, remaining }, meta }`. */
export interface ToolResult<T = unknown> {
  data: T;
  notes?: string[];
  credits?: { charged?: number; remaining?: number };
  meta?: { tool?: string; generatedAt?: string; durationMs?: number };
}

/** Error returned by the StalkChain API (`{ error: { code, message, ... } }`). */
export class StalkChainError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, body: unknown) {
    const err = (body as { error?: Record<string, unknown> } | undefined)?.error ?? {};
    super(typeof err.message === 'string' ? err.message : `HTTP ${status}`);
    this.name = 'StalkChainError';
    this.status = status;
    this.code = typeof err.code === 'string' ? err.code : `http_${status}`;
  }
}

export class StalkChain {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl: string = DEFAULT_BASE_URL,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
      'User-Agent': 'stalkchain-discord',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let parsed: unknown = text;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        // Non-JSON body (e.g. a proxy error page): keep the raw text for the error.
      }
    }
    if (!res.ok) throw new StalkChainError(res.status, parsed);
    return parsed as T;
  }

  /** POST /api/v1/tools/<tool> with `args` as the JSON body. */
  call<T>(tool: Tool, args: Record<string, unknown>): Promise<ToolResult<T>> {
    if (!TOOLS.includes(tool)) throw new Error(`Tool not allowed: ${tool}`);
    return this.request<ToolResult<T>>('POST', `/api/v1/tools/${tool}`, args);
  }

  /** GET /api/v1/me: balance of the calling key. Free; used to check a key before saving it. */
  me(): Promise<{ data: { credits?: number; email?: string } }> {
    return this.request('GET', '/api/v1/me');
  }
}
