export const DEFAULT_BASE_URL = 'https://data.stalkchain.com';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface StalkChainOptions {
  /** API key from https://data.stalkchain.com/dashboard (sc_...). Optional for free endpoints. */
  apiKey?: string;
  /** Defaults to https://data.stalkchain.com */
  baseUrl?: string;
  /** Inject a fetch implementation (tests, proxies). Defaults to globalThis.fetch. */
  fetch?: FetchLike;
  /** Sent as User-Agent. */
  userAgent?: string;
}

export interface CallOptions {
  /** Refuse the call if it is estimated above this many credits (X-Max-Credits). */
  maxCredits?: number;
  /** Retry safely: same key + same args within 60 minutes returns the first answer, charged 0. */
  idempotencyKey?: string;
}

export interface ToolSummary {
  name: string;
  description?: string;
  inputSchema?: unknown;
  [key: string]: unknown;
}

/** Error returned by the StalkChain API (`{ error: { code, message, next_steps } }`). */
export class StalkChainError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly nextSteps: string[];
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    const err = (body as { error?: Record<string, unknown> } | undefined)?.error ?? {};
    const message = typeof err.message === 'string' ? err.message : `HTTP ${status}`;
    super(message);
    this.name = 'StalkChainError';
    this.status = status;
    this.code = typeof err.code === 'string' ? err.code : `http_${status}`;
    this.retryable = err.retryable === true;
    this.nextSteps = Array.isArray(err.next_steps) ? (err.next_steps as string[]) : [];
    this.body = body;
  }
}

/** The tool-list endpoint wraps its array; accept the shapes it can come in. */
export function extractTools(body: unknown): ToolSummary[] {
  const b = body as Record<string, unknown> | unknown[] | undefined;
  const candidates = [
    b,
    (b as Record<string, unknown> | undefined)?.tools,
    (b as Record<string, unknown> | undefined)?.data,
    ((b as Record<string, unknown> | undefined)?.data as Record<string, unknown> | undefined)?.tools,
  ];
  const list = candidates.find(Array.isArray) as unknown[] | undefined;
  if (!list) return [];
  return list
    .map((t) => (typeof t === 'string' ? { name: t } : (t as ToolSummary)))
    .filter((t) => t && typeof t.name === 'string');
}

/** Minimal client for the StalkChain Data REST API (https://data.stalkchain.com/docs). */
export class StalkChain {
  readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: FetchLike;
  private readonly userAgent: string;

  constructor(options: StalkChainOptions = {}) {
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    const f = options.fetch ?? (globalThis.fetch as FetchLike | undefined);
    if (!f) throw new Error('No fetch implementation available: use Node 18+ or pass options.fetch');
    this.fetchImpl = f;
    this.userAgent = options.userAgent ?? 'stalkchain-js';
  }

  async request<T = unknown>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const h: Record<string, string> = { Accept: 'application/json', 'User-Agent': this.userAgent, ...headers };
    if (this.apiKey) h.Authorization = `Bearer ${this.apiKey}`;
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = text;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        // Non-JSON body (e.g. an HTML error page from a proxy): keep the raw text.
      }
    }
    if (!res.ok) throw new StalkChainError(res.status, parsed);
    return parsed as T;
  }

  /** Run any tool: POST /api/v1/tools/<tool> with `args` as the JSON body. */
  call<T = unknown>(tool: string, args: Record<string, unknown> = {}, options: CallOptions = {}): Promise<T> {
    if (!/^[a-z0-9_]+$/i.test(tool)) throw new Error(`Invalid tool name: ${tool}`);
    const headers: Record<string, string> = {};
    if (options.maxCredits !== undefined) headers['X-Max-Credits'] = String(options.maxCredits);
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
    return this.request<T>('POST', `/api/v1/tools/${tool}`, args, headers);
  }

  /** GET /api/v1/tools: every tool with its JSON-schema input (needs a key). */
  async listTools(): Promise<ToolSummary[]> {
    return extractTools(await this.request('GET', '/api/v1/tools'));
  }

  /** GET /api/v1/me: balance and usage of the calling key. */
  me<T = unknown>(): Promise<T> {
    return this.request<T>('GET', '/api/v1/me');
  }

  /** GET /api/v1/catalog/search?q=: free, no key needed. */
  searchCatalog<T = unknown>(q: string): Promise<T> {
    return this.request<T>('GET', `/api/v1/catalog/search?q=${encodeURIComponent(q)}`);
  }

  /** POST /api/v1/quote: price a call before running it (free). */
  quote<T = unknown>(tool: string, params: Record<string, unknown> = {}): Promise<T> {
    return this.request<T>('POST', '/api/v1/quote', { tool, params });
  }

  // Convenience wrappers for the most used tools.
  tokenOnchain<T = unknown>(token: string): Promise<T> {
    return this.call<T>('stalkchain_token_onchain', { token });
  }

  walletPortfolio<T = unknown>(wallet: string, chains?: string[]): Promise<T> {
    return this.call<T>('stalkchain_wallet_portfolio', chains?.length ? { wallet, chains } : { wallet });
  }

  leaderboard<T = unknown>(window: '24h' | '7d' | '30d' | 'all' = '7d', limit?: number): Promise<T> {
    return this.call<T>('stalkchain_fomo_leaderboard', limit ? { window, limit } : { window });
  }
}
