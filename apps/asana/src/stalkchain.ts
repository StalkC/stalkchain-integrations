// Minimal StalkChain Data client, vendored from packages/cli/src/sdk.ts (trimmed to what the app uses).
// Read-only research tools only: this app never calls trading or agent_* tools.

export const DEFAULT_BASE_URL = 'https://data.stalkchain.com';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Error returned by the StalkChain API (`{ error: { code, message, next_steps, retryable } }`). */
export class StalkChainError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly nextSteps: string[];

  constructor(status: number, body: unknown) {
    const err = (body as { error?: Record<string, unknown> } | undefined)?.error ?? {};
    super(typeof err.message === 'string' ? err.message : `StalkChain returned HTTP ${status}`);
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
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
      'User-Agent': 'stalkchain-asana',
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
        // Non-JSON body (proxy error page): keep raw text for the error.
      }
    }
    if (!res.ok) throw new StalkChainError(res.status, parsed);
    return parsed as T;
  }

  /** POST /api/v1/tools/<tool>; returns the tool's `data` payload. */
  async call(tool: string, args: Record<string, unknown>): Promise<unknown> {
    if (!/^stalkchain_[a-z0-9_]+$/.test(tool) || tool.startsWith('stalkchain_agent_')) {
      throw new Error(`Tool not allowed: ${tool}`);
    }
    const res = await this.request<{ data?: unknown }>('POST', `/api/v1/tools/${tool}`, args);
    return res && typeof res === 'object' && 'data' in res ? res.data : res;
  }

  /** GET /api/v1/me: validates the key and returns balance (no credits charged). */
  me(): Promise<unknown> {
    return this.request('GET', '/api/v1/me');
  }
}

export function describeError(err: unknown): string {
  if (err instanceof StalkChainError) {
    if (err.status === 401 || err.status === 403) {
      return 'StalkChain rejected the API key. Reconnect StalkChain with a key from data.stalkchain.com/dashboard.';
    }
    if (err.status === 402) return 'Your StalkChain plan is out of credits. Top up at data.stalkchain.com/dashboard.';
    return `StalkChain: ${err.message}`.slice(0, 200);
  }
  return 'StalkChain is unreachable right now. Try again in a minute.';
}
