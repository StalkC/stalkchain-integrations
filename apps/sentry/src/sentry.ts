// Sentry REST API calls made on behalf of one installation.

import { randomToken, signJwtHs256 } from './crypto';
import type { Installation, Store } from './store';

export interface SentryCredentials {
  clientId: string;
  clientSecret: string;
}

export interface TokenGrant {
  token: string;
  refreshToken: string;
  expiresAt: string;
}

export class SentryApiError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    readonly body: string,
  ) {
    super(`Sentry API ${status} on ${path}: ${body.slice(0, 200)}`);
    this.name = 'SentryApiError';
  }
}

async function jsonOrThrow<T>(res: Response, path: string): Promise<T> {
  const text = await res.text();
  if (!res.ok) throw new SentryApiError(res.status, path, text);
  return (text ? JSON.parse(text) : {}) as T;
}

function grantOf(body: { token?: string; refreshToken?: string; expiresAt?: string }): TokenGrant {
  if (!body.token || !body.refreshToken || !body.expiresAt) throw new Error('Sentry returned no token');
  return { token: body.token, refreshToken: body.refreshToken, expiresAt: body.expiresAt };
}

/** Exchange the grant code from the install redirect for the first token. */
export async function exchangeCode(apiBase: string, installationId: string, code: string, creds: SentryCredentials, fetchImpl: typeof fetch = fetch): Promise<TokenGrant> {
  const path = `/api/0/sentry-app-installations/${encodeURIComponent(installationId)}/authorizations/`;
  const res = await fetchImpl(`${apiBase}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grant_type: 'authorization_code', code, client_id: creds.clientId, client_secret: creds.clientSecret }),
  });
  return grantOf(await jsonOrThrow(res, path));
}

/** Sentry's recommended refresh: a one-minute HS256 JWT signed with the client secret. */
export async function refreshWithJwt(apiBase: string, installationId: string, creds: SentryCredentials, fetchImpl: typeof fetch = fetch): Promise<TokenGrant> {
  const now = Math.floor(Date.now() / 1000);
  const jwt = await signJwtHs256({ iss: creds.clientId, sub: creds.clientId, iat: now, exp: now + 60, jti: randomToken() }, creds.clientSecret);
  const path = `/api/0/sentry-app-installations/${encodeURIComponent(installationId)}/authorizations/`;
  const res = await fetchImpl(`${apiBase}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ grant_type: 'urn:sentry:params:oauth:grant-type:jwt-bearer' }),
  });
  return grantOf(await jsonOrThrow(res, path));
}

export class SentryClient {
  constructor(
    private inst: Installation,
    private readonly store: Store,
    private readonly creds: SentryCredentials,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  /** Tokens last eight hours; refresh five minutes early. */
  private async token(): Promise<string> {
    if (Date.parse(this.inst.expiresAt) - Date.now() > 5 * 60_000) return this.inst.token;
    const grant = await refreshWithJwt(this.inst.apiBase, this.inst.uuid, this.creds, this.fetchImpl);
    this.inst = { ...this.inst, ...grant };
    await this.store.putInstallation(this.inst);
    return grant.token;
  }

  private async request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.inst.apiBase}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await this.token()}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return jsonOrThrow<T>(res, path);
  }

  /** Mark the installation installed (the integration has "Verify Install" switched on). */
  verifyInstall(): Promise<unknown> {
    return this.request('PUT', `/api/0/sentry-app-installations/${encodeURIComponent(this.inst.uuid)}/`, { status: 'installed' });
  }

  latestEvent(issueId: string): Promise<Record<string, unknown>> {
    const org = encodeURIComponent(this.inst.orgSlug);
    return this.request('GET', `/api/0/organizations/${org}/issues/${encodeURIComponent(issueId)}/events/latest/?collapse=adjacentEvents`);
  }

  /** Add a Markdown comment to the issue's activity (scope event:write). */
  addNote(issueId: string, text: string): Promise<unknown> {
    const org = encodeURIComponent(this.inst.orgSlug);
    return this.request('POST', `/api/0/organizations/${org}/issues/${encodeURIComponent(issueId)}/notes/`, { text });
  }
}

/** API origin from a webhook URL such as https://de.sentry.io/api/0/...; falls back to the default. */
export function apiBaseFrom(url: unknown, fallback: string): string {
  if (typeof url !== 'string') return fallback;
  try {
    const u = new URL(url);
    return u.pathname.startsWith('/api/0/') && /(^|\.)sentry\.io$/.test(u.hostname) ? u.origin : fallback;
  } catch {
    return fallback;
  }
}
