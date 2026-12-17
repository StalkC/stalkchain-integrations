/**
 * Trimmed copy of packages/cli/src/sdk.ts (the StalkChain client): only the calls this app makes.
 * Kept as a copy because apps/* are standalone npm projects.
 */
export const DEFAULT_BASE_URL = "https://data.stalkchain.com";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Error returned by the StalkChain API (`{ error: { code, message, next_steps, retryable } }`). */
export class StalkChainError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly nextSteps: string[];

  constructor(status: number, body: unknown) {
    const err =
      (body as { error?: Record<string, unknown> } | undefined)?.error ?? {};
    super(typeof err.message === "string" ? err.message : `HTTP ${status}`);
    this.name = "StalkChainError";
    this.status = status;
    this.code = typeof err.code === "string" ? err.code : `http_${status}`;
    this.retryable = err.retryable === true;
    this.nextSteps = Array.isArray(err.next_steps)
      ? (err.next_steps as string[])
      : [];
  }
}

export type ToolResult<T> = { data?: T; notes?: string[] };

export class StalkChain {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl: string = DEFAULT_BASE_URL,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${this.apiKey}`,
        "User-Agent": "stalkchain-canva",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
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

  /**
   * POST /api/v1/tools/<tool>. `maxCredits` sets X-Max-Credits so a call never costs
   * more than the price the app was built against.
   */
  call<T>(
    tool: string,
    args: Record<string, unknown>,
    maxCredits: number,
  ): Promise<ToolResult<T>> {
    if (!/^[a-z0-9_]+$/.test(tool)) throw new Error(`Invalid tool: ${tool}`);
    return this.request("POST", `/api/v1/tools/${tool}`, args, {
      "X-Max-Credits": String(maxCredits),
    });
  }

  /** GET /api/v1/me: checks the key (used once, when the user connects). */
  me<T = unknown>(): Promise<T> {
    return this.request("GET", "/api/v1/me");
  }
}
