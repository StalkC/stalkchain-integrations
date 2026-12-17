/**
 * A minimal OAuth 2.0 authorization server (authorization code + PKCE S256, refresh, revocation)
 * so Canva's built-in OAuth (auth.initOauth) can connect a user's own StalkChain API key.
 *
 * StalkChain only has API keys. Canva requires sign-in to happen in its authorization tab, not
 * inside the app iframe, and recommends against keeping credentials in web storage. So the key is
 * typed into /oauth/authorize, checked against GET /api/v1/me, encrypted with AES-GCM and stored in
 * KV. Canva only ever holds an opaque access token that points at that record.
 */
import type { Env } from "./env";
import { decrypt, encrypt, randomToken, safeEqual, sha256 } from "./crypto";
import { connectPage, errorPage, type AuthorizeParams } from "./pages";
import { StalkChain, StalkChainError, DEFAULT_BASE_URL } from "./stalkchain";

export const CODE_TTL_SECONDS = 300;
export const ACCESS_TTL_SECONDS = 30 * 24 * 60 * 60;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
type CodeRecord = { k: string; cc: string; ru: string };
type AccessRecord = { k: string; r: string };

/** `redirectOrigin` is allowed as a form-action because browsers apply it to the redirect after submit. */
const html = (body: string, status = 200, redirectOrigin = "") =>
  new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${redirectOrigin}; base-uri 'none'; frame-ancestors 'none'`,
    },
  });

export const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers,
    },
  });

const oauthError = (error: string, description: string, status = 400) =>
  json({ error, error_description: description }, status);

function allowedRedirects(env: Env): string[] {
  return env.ALLOWED_REDIRECT_URIS.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Validates the authorize request. Errors here are shown on the page, never redirected (RFC 6749 §4.1.2.1). */
function readAuthorizeParams(
  env: Env,
  source: URLSearchParams,
): { ok: true; params: AuthorizeParams } | { ok: false; message: string } {
  const get = (k: string) => source.get(k) ?? "";
  const params: AuthorizeParams = {
    client_id: get("client_id"),
    redirect_uri: get("redirect_uri"),
    state: get("state"),
    code_challenge: get("code_challenge"),
    code_challenge_method: get("code_challenge_method"),
    scope: get("scope"),
  };
  if (source.has("response_type") && get("response_type") !== "code") {
    return { ok: false, message: "Unsupported response_type." };
  }
  if (!safeEqual(params.client_id, env.OAUTH_CLIENT_ID)) {
    return { ok: false, message: "Unknown client_id." };
  }
  if (!allowedRedirects(env).includes(params.redirect_uri)) {
    return { ok: false, message: "This redirect_uri is not registered." };
  }
  if (!params.state) return { ok: false, message: "Missing state." };
  if (!params.code_challenge || params.code_challenge_method !== "S256") {
    return { ok: false, message: "PKCE with S256 is required." };
  }
  return { ok: true, params };
}

/** GET /oauth/authorize: the connect page. */
export function authorizePage(env: Env, url: URL): Response {
  const parsed = readAuthorizeParams(env, url.searchParams);
  if (!parsed.ok) return html(errorPage(parsed.message), 400);
  return html(
    connectPage(parsed.params),
    200,
    new URL(parsed.params.redirect_uri).origin,
  );
}

/** POST /oauth/authorize: check the key, store it, redirect back to Canva with a one-time code. */
export async function authorizeSubmit(
  env: Env,
  request: Request,
  fetchImpl?: FetchLike,
): Promise<Response> {
  const form = new URLSearchParams(await request.text());
  const parsed = readAuthorizeParams(env, form);
  if (!parsed.ok) return html(errorPage(parsed.message), 400);
  const { params } = parsed;
  const page = (message: string, status: number) =>
    html(
      connectPage(params, message),
      status,
      new URL(params.redirect_uri).origin,
    );
  const apiKey = (form.get("api_key") ?? "").trim();
  if (!/^sc_[A-Za-z0-9_-]{8,200}$/.test(apiKey)) {
    return page(
      "That doesn't look like a StalkChain API key. Keys start with sc_.",
      400,
    );
  }
  try {
    await new StalkChain(
      apiKey,
      env.STALKCHAIN_BASE_URL ?? DEFAULT_BASE_URL,
      fetchImpl,
    ).me();
  } catch (e) {
    if (
      e instanceof StalkChainError &&
      (e.status === 401 || e.status === 403)
    ) {
      return page(
        "StalkChain didn't accept this key. Check it on your dashboard and try again.",
        400,
      );
    }
    return page(
      "StalkChain couldn't be reached to check the key. Try again in a minute.",
      502,
    );
  }
  const code = randomToken();
  const record: CodeRecord = {
    k: await encrypt(env.TOKEN_ENCRYPTION_KEY, apiKey),
    cc: params.code_challenge,
    ru: params.redirect_uri,
  };
  await env.TOKENS.put(`code:${await sha256(code)}`, JSON.stringify(record), {
    expirationTtl: CODE_TTL_SECONDS,
  });
  const back = new URL(params.redirect_uri);
  back.searchParams.set("code", code);
  back.searchParams.set("state", params.state);
  return new Response(null, {
    status: 302,
    headers: { Location: back.toString(), "Cache-Control": "no-store" },
  });
}

/** Client authentication: Basic header (Canva's default) or body parameters. */
function clientAuthenticated(
  env: Env,
  request: Request,
  form: URLSearchParams,
): boolean {
  let id = form.get("client_id") ?? "";
  let secret = form.get("client_secret") ?? "";
  const header = request.headers.get("Authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const i = decoded.indexOf(":");
      id = decodeURIComponent(decoded.slice(0, i));
      secret = decodeURIComponent(decoded.slice(i + 1));
    } catch {
      return false;
    }
  }
  return (
    safeEqual(id, env.OAUTH_CLIENT_ID) &&
    safeEqual(secret, env.OAUTH_CLIENT_SECRET)
  );
}

async function issueAccessToken(
  env: Env,
  sealedKey: string,
  refreshHash: string,
) {
  const accessToken = randomToken();
  const record: AccessRecord = { k: sealedKey, r: refreshHash };
  await env.TOKENS.put(
    `access:${await sha256(accessToken)}`,
    JSON.stringify(record),
    {
      expirationTtl: ACCESS_TTL_SECONDS,
    },
  );
  return accessToken;
}

/** POST /oauth/token: authorization_code and refresh_token grants. */
export async function token(env: Env, request: Request): Promise<Response> {
  const form = new URLSearchParams(await request.text());
  if (!clientAuthenticated(env, request, form)) {
    return oauthError("invalid_client", "Client authentication failed", 401);
  }
  const grant = form.get("grant_type");

  if (grant === "authorization_code") {
    const key = `code:${await sha256(form.get("code") ?? "")}`;
    const raw = await env.TOKENS.get(key);
    if (!raw) return oauthError("invalid_grant", "Unknown or expired code");
    // One-time use: delete before anything else can go wrong.
    await env.TOKENS.delete(key);
    const code = JSON.parse(raw) as CodeRecord;
    if (code.ru !== (form.get("redirect_uri") ?? "")) {
      return oauthError("invalid_grant", "redirect_uri does not match");
    }
    const verifier = form.get("code_verifier") ?? "";
    if (!verifier || !safeEqual(await sha256(verifier), code.cc)) {
      return oauthError("invalid_grant", "PKCE verification failed");
    }
    const refreshToken = randomToken();
    const refreshHash = await sha256(refreshToken);
    await env.TOKENS.put(
      `refresh:${refreshHash}`,
      JSON.stringify({ k: code.k }),
    );
    const accessToken = await issueAccessToken(env, code.k, refreshHash);
    return json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TTL_SECONDS,
      refresh_token: refreshToken,
    });
  }

  if (grant === "refresh_token") {
    const refreshToken = form.get("refresh_token") ?? "";
    const refreshHash = await sha256(refreshToken);
    const raw = await env.TOKENS.get(`refresh:${refreshHash}`);
    if (!raw)
      return oauthError("invalid_grant", "Unknown or revoked refresh token");
    const { k } = JSON.parse(raw) as { k: string };
    const accessToken = await issueAccessToken(env, k, refreshHash);
    return json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TTL_SECONDS,
      refresh_token: refreshToken,
    });
  }

  return oauthError(
    "unsupported_grant_type",
    "Use authorization_code or refresh_token",
  );
}

/**
 * POST /oauth/revoke (RFC 7009). Canva calls it when the user removes the app or disconnects.
 * Revoking either token deletes the refresh record, which every access token checks.
 */
export async function revoke(env: Env, request: Request): Promise<Response> {
  const form = new URLSearchParams(await request.text());
  if (!clientAuthenticated(env, request, form)) {
    return oauthError("invalid_client", "Client authentication failed", 401);
  }
  const hash = await sha256(form.get("token") ?? "");
  const access = await env.TOKENS.get(`access:${hash}`);
  if (access) {
    await env.TOKENS.delete(`access:${hash}`);
    await env.TOKENS.delete(
      `refresh:${(JSON.parse(access) as AccessRecord).r}`,
    );
  }
  await env.TOKENS.delete(`refresh:${hash}`);
  return new Response(null, { status: 200 });
}

/** Bearer access token -> the user's StalkChain API key, or null if unknown, expired or revoked. */
export async function apiKeyForAccessToken(
  env: Env,
  accessToken: string,
): Promise<string | null> {
  if (!accessToken) return null;
  const raw = await env.TOKENS.get(`access:${await sha256(accessToken)}`);
  if (!raw) return null;
  const record = JSON.parse(raw) as AccessRecord;
  if (!(await env.TOKENS.get(`refresh:${record.r}`))) return null;
  return decrypt(env.TOKEN_ENCRYPTION_KEY, record.k);
}
