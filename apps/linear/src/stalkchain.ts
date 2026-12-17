// Trimmed from packages/cli/src/sdk.ts: the StalkChain Data REST client, with an allowlist so this
// read-only research app can never reach trading or agent tools.
import type { FetchLike } from './env';

export const DEFAULT_BASE_URL = 'https://data.stalkchain.com';

/** Every tool this app calls. Read-only; agent_* and other trading tools are deliberately absent. */
export const ALLOWED_TOOLS = new Set([
  'stalkchain_alert_list', // 0 credits: the user's own alerts and when they fired
  'stalkchain_fomo_alerts', // live feed, opt-in per workspace
  'stalkchain_token_quality',
  'stalkchain_fomo_kol_holders',
  'stalkchain_fomo_trader_report',
]);

export class StalkChainError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly nextSteps: string[];

  constructor(status: number, body: unknown) {
    const err = (body as { error?: Record<string, unknown> } | undefined)?.error ?? {};
    super(typeof err.message === 'string' ? err.message : `HTTP ${status}`);
    this.name = 'StalkChainError';
    this.status = status;
    this.code = typeof err.code === 'string' ? err.code : `http_${status}`;
    this.retryable = err.retryable === true;
    this.nextSteps = Array.isArray(err.next_steps) ? (err.next_steps as string[]) : [];
  }
}

export interface CallOptions {
  /** Refuse the call if it is estimated above this many credits (X-Max-Credits). */
  maxCredits?: number;
  /** Same key + same args within 60 minutes returns the first answer, charged 0. */
  idempotencyKey?: string;
}

export class StalkChain {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = (i, init) => fetch(i, init),
    baseUrl: string = DEFAULT_BASE_URL,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'stalkchain-linear',
      Authorization: `Bearer ${this.apiKey}`,
      ...extra,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = text;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        // Non-JSON body (a proxy error page): keep the raw text for the error.
      }
    }
    if (!res.ok) throw new StalkChainError(res.status, parsed);
    return parsed as T;
  }

  call<T = unknown>(tool: string, args: Record<string, unknown> = {}, options: CallOptions = {}): Promise<T> {
    if (!ALLOWED_TOOLS.has(tool)) throw new Error(`Tool not allowed in the Linear app: ${tool}`);
    const headers: Record<string, string> = {};
    if (options.maxCredits !== undefined) headers['X-Max-Credits'] = String(options.maxCredits);
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
    return this.request<T>('POST', `/api/v1/tools/${tool}`, args, headers);
  }

  /** GET /api/v1/me: used once to check a pasted key before saving it. */
  me<T = unknown>(): Promise<T> {
    return this.request<T>('GET', '/api/v1/me');
  }
}

/** Tool results wrap their payload in `data`. */
export function dataOf(body: unknown): unknown {
  return body && typeof body === 'object' && 'data' in body ? (body as { data: unknown }).data : body;
}
