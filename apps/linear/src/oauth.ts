import type { Env, FetchLike } from './env';
import type { OrgRecord, Store } from './store';

export const AUTHORIZE_URL = 'https://linear.app/oauth/authorize';
export const TOKEN_URL = 'https://api.linear.app/oauth/token';
export const REVOKE_URL = 'https://api.linear.app/oauth/revoke';
/** read + write: create issues, the StalkChain label, comments and attachments. */
export const SCOPES = 'read,write';

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

export class OAuthError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`Linear OAuth token request failed (${status})`);
    this.name = 'OAuthError';
  }
}

export function redirectUri(env: Env): string {
  return `${env.PUBLIC_URL.replace(/\/+$/, '')}/oauth/callback`;
}

/** actor=app: issues and comments are created as the StalkChain app, not the admin who installed it. */
export function authorizeUrl(env: Env, state: string): string {
  const u = new URL(AUTHORIZE_URL);
  u.searchParams.set('client_id', env.LINEAR_CLIENT_ID);
  u.searchParams.set('redirect_uri', redirectUri(env));
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', SCOPES);
  u.searchParams.set('state', state);
  u.searchParams.set('actor', 'app');
  u.searchParams.set('prompt', 'consent');
  return u.toString();
}

async function tokenRequest(form: Record<string, string>, fetchImpl: FetchLike): Promise<TokenResponse> {
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
  });
  const text = await res.text();
  if (!res.ok) throw new OAuthError(res.status, text);
  return JSON.parse(text) as TokenResponse;
}

export function exchangeCode(env: Env, code: string, fetchImpl: FetchLike): Promise<TokenResponse> {
  return tokenRequest(
    {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(env),
      client_id: env.LINEAR_CLIENT_ID,
      client_secret: env.LINEAR_CLIENT_SECRET,
    },
    fetchImpl,
  );
}

export function refreshTokens(env: Env, refreshToken: string, fetchImpl: FetchLike): Promise<TokenResponse> {
  return tokenRequest(
    {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: env.LINEAR_CLIENT_ID,
      client_secret: env.LINEAR_CLIENT_SECRET,
    },
    fetchImpl,
  );
}

export async function revokeToken(token: string, fetchImpl: FetchLike): Promise<void> {
  await fetchImpl(REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token, token_type_hint: 'access_token' }).toString(),
  });
}

export function applyTokens(org: Pick<OrgRecord, 'accessToken' | 'refreshToken' | 'expiresAt'>, t: TokenResponse, now = Date.now()): void {
  org.accessToken = t.access_token;
  org.refreshToken = t.refresh_token;
  org.expiresAt = now + t.expires_in * 1000;
}

const REFRESH_MARGIN_MS = 10 * 60 * 1000;

/**
 * Linear access tokens last 24 h; refresh tokens 30 days and rotate on use. Refresh ahead of expiry
 * and save the new pair at once. A rejected refresh means the workspace must reinstall.
 */
export async function accessTokenFor(env: Env, store: Store, org: OrgRecord, fetchImpl: FetchLike, now = Date.now()): Promise<string | null> {
  if (org.needsReauth) return null;
  if (org.expiresAt - now > REFRESH_MARGIN_MS) return org.accessToken;
  try {
    applyTokens(org, await refreshTokens(env, org.refreshToken, fetchImpl), now);
  } catch (err) {
    if (err instanceof OAuthError && err.status >= 400 && err.status < 500) {
      org.needsReauth = true;
      await store.putOrg(org);
      return null;
    }
    throw err;
  }
  await store.putOrg(org);
  return org.accessToken;
}
