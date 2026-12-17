// Minimal StalkChain Data REST client, vendored from packages/cli/src/sdk.ts
// (this app is a standalone package and runs on Workers, so it carries its own copy).
export const DEFAULT_BASE_URL = 'https://data.stalkchain.com';

/** Every tool answers `{ data, notes, credits: { charged, remaining }, meta }`. */
export interface ToolResult<T = unknown> {
  data: T;
  notes?: string[];
  credits?: { charged?: number; remaining?: number };
  meta?: { tool?: string; generatedAt?: string; durationMs?: number };
}

/** Error returned by the StalkChain API (`{ error: { code, message, next_steps, retryable } }`). */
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
      'User-Agent': 'stalkchain-slack',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${this.baseUrl}${path}`, {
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
        // Non-JSON body (e.g. a proxy error page): keep the raw text for the error.
      }
    }
    if (!res.ok) throw new StalkChainError(res.status, parsed);
    return parsed as T;
  }

  /** POST /api/v1/tools/<tool> with `args` as the JSON body. */
  call<T>(tool: string, args: Record<string, unknown> = {}): Promise<ToolResult<T>> {
    if (!/^stalkchain_[a-z0-9_]+$/.test(tool)) throw new Error(`Invalid tool name: ${tool}`);
    return this.request<ToolResult<T>>('POST', `/api/v1/tools/${tool}`, args);
  }

  /** GET /api/v1/me: balance of the calling key. Free; used to check a key before saving it. */
  me(): Promise<{ data: { credits?: number; email?: string } }> {
    return this.request('GET', '/api/v1/me');
  }
}
