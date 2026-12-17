/**
 * Cloudflare Worker behind the StalkChain Canva app.
 *
 *   GET  /oauth/authorize   connect page (Canva's authorization tab)
 *   POST /oauth/authorize   check + store the user's StalkChain API key, redirect to Canva with a code
 *   POST /oauth/token       Canva exchanges the code / refresh token
 *   POST /oauth/revoke      Canva revokes on disconnect or app removal
 *   POST /api/card          { kind: "token" | "trader", query } -> card JSON (Bearer access token)
 *   GET  /health
 */
import type { Env } from "./env";
import { validateCardRequest } from "../src/card/types";
import { buildTokenCard, buildTraderCard } from "./cards";
import {
  apiKeyForAccessToken,
  authorizePage,
  authorizeSubmit,
  json,
  revoke,
  token,
} from "./oauth";
import { DEFAULT_BASE_URL, StalkChain, StalkChainError } from "./stalkchain";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== env.CANVA_APP_ORIGIN) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

async function card(
  env: Env,
  request: Request,
  cors: Record<string, string>,
  fetchImpl?: FetchLike,
): Promise<Response> {
  const auth = request.headers.get("Authorization") ?? "";
  const apiKey = await apiKeyForAccessToken(
    env,
    auth.startsWith("Bearer ") ? auth.slice(7).trim() : "",
  );
  if (!apiKey) {
    return json(
      {
        error: {
          code: "not_connected",
          message: "Connect your StalkChain account again.",
        },
      },
      401,
      cors,
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(
      { error: { code: "bad_request", message: "Body must be JSON" } },
      400,
      cors,
    );
  }
  const parsed = validateCardRequest(body);
  if (!parsed.ok) {
    return json(
      { error: { code: "bad_request", message: parsed.error } },
      400,
      cors,
    );
  }
  const client = new StalkChain(
    apiKey,
    env.STALKCHAIN_BASE_URL ?? DEFAULT_BASE_URL,
    fetchImpl,
  );
  try {
    const result =
      parsed.value.kind === "token"
        ? await buildTokenCard(client, parsed.value.query)
        : await buildTraderCard(client, parsed.value.query);
    return json({ card: result }, 200, cors);
  } catch (e) {
    if (e instanceof StalkChainError) {
      // 401/403 from StalkChain means the stored key was revoked: the app asks the user to reconnect.
      const status = e.status === 403 ? 401 : e.status >= 500 ? 502 : e.status;
      const code =
        e.status === 401 || e.status === 403 ? "not_connected" : e.code;
      return json(
        { error: { code, message: e.message, retryable: e.retryable } },
        status,
        cors,
      );
    }
    throw e;
  }
}

export async function handle(
  request: Request,
  env: Env,
  fetchImpl?: FetchLike,
): Promise<Response> {
  const url = new URL(request.url);
  const route = `${request.method} ${url.pathname}`;
  const cors = corsHeaders(env, request);

  switch (route) {
    case "GET /health":
      return json({ ok: true });
    case "GET /oauth/authorize":
      return authorizePage(env, url);
    case "POST /oauth/authorize":
      return authorizeSubmit(env, request, fetchImpl);
    case "POST /oauth/token":
      return token(env, request);
    case "POST /oauth/revoke":
      return revoke(env, request);
    case "OPTIONS /api/card":
      return new Response(null, { status: 204, headers: cors });
    case "POST /api/card":
      return card(env, request, cors, fetchImpl);
    default:
      return json({ error: { code: "not_found", message: "Not found" } }, 404);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
