// Trimmed copy of packages/cli/src/sdk.ts: this app is a standalone npm project
// (own lockfile, deployed as a Worker), so it vendors the few calls it needs.

export const DEFAULT_BASE_URL = 'https://data.stalkchain.com';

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

/** Successful tool response envelope (components.schemas.ToolResult in openapi.json). */
export interface ToolResult<T = unknown> {
  data?: T;
  notes?: string[];
  credits: { charged?: number; remaining: number };
  meta: { tool: string; generatedAt: string; durationMs: number };
}

export class StalkChain {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string = DEFAULT_BASE_URL,
  ) {}

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const h: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'stalkchain-notion/0.1',
      Authorization: `Bearer ${this.apiKey}`,
      ...headers,
    };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await fetch(`${this.baseUrl.replace(/\/+$/, '')}${path}`, {
      method,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      // Non-JSON body (proxy error page): keep the raw text for the error.
    }
    if (!res.ok) throw new StalkChainError(res.status, parsed);
    return parsed as T;
  }

  /** POST /api/v1/tools/<tool>. `maxCredits` sends X-Max-Credits so a call can never cost more. */
  call<T = unknown>(tool: string, args: Record<string, unknown>, maxCredits?: number): Promise<ToolResult<T>> {
    if (!/^[a-z0-9_]+$/.test(tool)) throw new Error(`Invalid tool name: ${tool}`);
    if (tool.startsWith('stalkchain_agent_')) throw new Error('Trading tools are never called by this integration');
    const headers: Record<string, string> = {};
    if (maxCredits !== undefined) headers['X-Max-Credits'] = String(maxCredits);
    return this.request<ToolResult<T>>('POST', `/api/v1/tools/${tool}`, args, headers);
  }

  /** GET /api/v1/me: free; used to validate a pasted key. */
  me<T = Record<string, unknown>>(): Promise<T> {
    return this.request<T>('GET', '/api/v1/me');
  }
}

/** Tools this integration uses, with their list price in credits (x-credits in openapi.json). */
export const TOOLS = {
  tokenBrief: { name: 'stalkchain_token_due_diligence_brief', credits: 1000 },
  walletPortfolio: { name: 'stalkchain_wallet_portfolio', credits: 250 },
  traderReport: { name: 'stalkchain_fomo_trader_report', credits: 1000 },
} as const;

export const EVM_CHAINS = ['robinhood', 'ethereum', 'base', 'bsc', 'monad', 'hyperliquid'] as const;
export type EvmChain = (typeof EVM_CHAINS)[number];
