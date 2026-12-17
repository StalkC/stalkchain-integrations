// Minimal StalkChain Data API client, vendored from packages/cli/src/sdk.ts and trimmed to what
// the extension needs. Kept dependency-free so it runs unchanged inside the Airtable iframe.

export const BASE_URL = 'https://data.stalkchain.com';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Error returned by the StalkChain API (`{ error: { code, message, next_steps, retryable } }`). */
export class StalkChainError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;
  readonly nextSteps: string[];

  constructor(status: number, body: unknown, retryAfterHeader: string | null = null) {
    const err = (body as { error?: Record<string, unknown> } | undefined)?.error ?? {};
    super(typeof err.message === 'string' ? err.message : `HTTP ${status}`);
    this.name = 'StalkChainError';
    this.status = status;
    this.code = typeof err.code === 'string' ? err.code : `http_${status}`;
    this.retryable = err.retryable === true || status === 429 || status >= 500;
    const fromBody = typeof err.retry_after_seconds === 'number' ? err.retry_after_seconds : null;
    const fromHeader = retryAfterHeader !== null && /^\d+$/.test(retryAfterHeader) ? Number(retryAfterHeader) : null;
    this.retryAfterSeconds = fromBody ?? fromHeader;
    this.nextSteps = Array.isArray(err.next_steps) ? (err.next_steps as string[]) : [];
  }
}

export interface ToolResponse<T = unknown> {
  data: T;
  /** Credits this call was charged (X-Credits-Charged or body.credits.charged). */
  charged: number | null;
  /** Balance after the call. */
  remaining: number | null;
}

export interface Quote {
  credits: number;
  balance: number | null;
}

function numberOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export class StalkChainClient {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = (input, init) => globalThis.fetch(input, init),
    private readonly baseUrl: string = BASE_URL,
  ) {}

  private async send(method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { Accept: 'application/json', ...headers };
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
        // Non-JSON body (an HTML error page from a proxy): keep the raw text for the error.
      }
    }
    if (!res.ok) throw new StalkChainError(res.status, parsed, res.headers.get('retry-after'));
    return { res, parsed: parsed as Record<string, unknown> };
  }

  /** POST /api/v1/tools/<tool>. `maxCredits` is sent as X-Max-Credits so the API refuses a pricier call. */
  async call<T = unknown>(tool: string, args: Record<string, unknown>, maxCredits?: number): Promise<ToolResponse<T>> {
    if (!/^stalkchain_[a-z0-9_]+$/.test(tool)) throw new Error(`Invalid tool name: ${tool}`);
    const headers: Record<string, string> = {};
    if (maxCredits !== undefined) headers['X-Max-Credits'] = String(maxCredits);
    const { res, parsed } = await this.send('POST', `/api/v1/tools/${tool}`, args, headers);
    const credits = (parsed.credits ?? {}) as Record<string, unknown>;
    const hCharged = res.headers.get('x-credits-charged');
    const hRemaining = res.headers.get('x-credits-remaining');
    return {
      data: parsed.data as T,
      charged: hCharged !== null ? Number(hCharged) : numberOrNull(credits.charged),
      remaining: hRemaining !== null ? Number(hRemaining) : numberOrNull(credits.remaining),
    };
  }

  /** POST /api/v1/quote: free price check for one call (works without a key; balance is null then). */
  async quote(tool: string, params: Record<string, unknown>): Promise<Quote> {
    const { parsed } = await this.send('POST', '/api/v1/quote', { tool, params });
    const data = (parsed.data ?? {}) as Record<string, unknown>;
    const credits = numberOrNull(data.credits_estimated);
    if (credits === null) throw new Error(`Quote for ${tool} returned no credit estimate`);
    return { credits, balance: numberOrNull(data.balance_credits) };
  }

  /** GET /api/v1/me: balance of the key. Used to validate the key in settings. */
  async me(): Promise<{ credits: number; email: string | null }> {
    const { parsed } = await this.send('GET', '/api/v1/me');
    const data = (parsed.data ?? {}) as Record<string, unknown>;
    return { credits: numberOrNull(data.credits) ?? 0, email: typeof data.email === 'string' ? data.email : null };
  }
}
