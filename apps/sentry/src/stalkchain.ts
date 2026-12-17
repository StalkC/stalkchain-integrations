// Minimal StalkChain Data client, vendored from packages/cli/src/sdk.ts (no cross-package import:
// each app in apps/ is a standalone npm project).

export const DEFAULT_BASE_URL = 'https://data.stalkchain.com';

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

/** Every tool answers `{ data, notes, credits, meta }`. */
export interface ToolResult<T = Record<string, unknown>> {
  data: T;
  notes?: string[];
  credits?: { charged?: number; remaining?: number };
}

export interface CallOptions {
  /** Same key + same args within 60 minutes returns the first answer, charged 0. */
  idempotencyKey?: string;
}

export class StalkChain {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl: string = DEFAULT_BASE_URL,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const h: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'stalkchain-sentry',
      Authorization: `Bearer ${this.apiKey}`,
      ...headers,
    };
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
    if (!res.ok) throw new StalkChainError(res.status, parsed);
    return parsed as T;
  }

  call<T = Record<string, unknown>>(tool: string, args: Record<string, unknown>, options: CallOptions = {}): Promise<ToolResult<T>> {
    if (!/^[a-z0-9_]+$/.test(tool)) throw new Error(`Invalid tool name: ${tool}`);
    const headers: Record<string, string> = {};
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
    return this.request('POST', `/api/v1/tools/${tool}`, args, headers);
  }

  /** GET /api/v1/me: validates the key and reports its balance. */
  me(): Promise<Record<string, unknown>> {
    return this.request('GET', '/api/v1/me');
  }
}
