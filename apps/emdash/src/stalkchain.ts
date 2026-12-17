/**
 * Minimal StalkChain Data client for the EmDash sandbox.
 *
 * Mirrors packages/cli/src/sdk.ts (POST /api/v1/tools/<tool>, Bearer key, `{ error: {...} }` bodies)
 * but takes the sandbox's `ctx.http.fetch`, because sandboxed plugins have no global network access:
 * the host only lets requests through to the hosts declared in emdash-plugin.jsonc.
 */

export const API_BASE = "https://data.stalkchain.com";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export class StalkChainApiError extends Error {
	readonly status: number;
	readonly code: string;
	readonly retryable: boolean;

	constructor(status: number, body: unknown) {
		const err = isRecord(body) && isRecord(body.error) ? body.error : {};
		super(typeof err.message === "string" ? err.message : `StalkChain API returned HTTP ${status}`);
		this.name = "StalkChainApiError";
		this.status = status;
		this.code = typeof err.code === "string" ? err.code : `http_${status}`;
		this.retryable = err.retryable === true || status >= 500 || status === 429;
	}
}

export interface ToolCallOptions {
	/** Refuse the call server-side if it would cost more than this many credits (X-Max-Credits). */
	maxCredits: number;
}

/** POST /api/v1/tools/<tool> and return the tool's `data` payload. */
export async function callTool(
	fetch: Fetch,
	apiKey: string,
	tool: string,
	args: Record<string, unknown>,
	options: ToolCallOptions,
): Promise<unknown> {
	if (!/^stalkchain_[a-z0-9_]+$/.test(tool)) throw new Error(`Invalid tool name: ${tool}`);
	const res = await fetch(`${API_BASE}/api/v1/tools/${tool}`, {
		method: "POST",
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			Authorization: `Bearer ${apiKey}`,
			"X-Max-Credits": String(options.maxCredits),
			"User-Agent": "stalkchain-emdash-plugin",
		},
		body: JSON.stringify(args),
	});
	const text = await res.text();
	let body: unknown = text;
	if (text) {
		try {
			body = JSON.parse(text);
		} catch {
			// A proxy error page is not JSON: keep the text, the status code carries the failure.
		}
	}
	if (!res.ok) throw new StalkChainApiError(res.status, body);
	return isRecord(body) ? body.data : undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
