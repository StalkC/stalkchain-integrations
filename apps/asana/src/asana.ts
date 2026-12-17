import { ASANA_ORIGIN, type Env } from './env';
import { getSecretJson, putSecretJson } from './store';

// Asana OAuth (https://developers.asana.com/docs/oauth) and the few REST calls the rule actions make.

export const AUTHORIZE_URL = `${ASANA_ORIGIN}/-/oauth_authorize`;
export const TOKEN_URL = `${ASANA_ORIGIN}/-/oauth_token`;
export const API_BASE = `${ASANA_ORIGIN}/api/1.0`;

export interface AsanaTokens {
  access_token: string;
  refresh_token?: string;
  /** epoch ms */
  expires_at: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  data?: { gid?: string; id?: number | string; name?: string; email?: string };
}

export function redirectUri(env: Env): string {
  return `${env.APP_ORIGIN}/oauth/callback`;
}

export function authorizeUrl(env: Env, state: string): string {
  const q = new URLSearchParams({
    client_id: env.ASANA_CLIENT_ID,
    redirect_uri: redirectUri(env),
    response_type: 'code',
    state,
  });
  return `${AUTHORIZE_URL}?${q}`;
}

async function tokenRequest(form: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form),
  });
  if (!res.ok) throw new Error(`Asana token endpoint returned ${res.status}`);
  return (await res.json()) as TokenResponse;
}

/** Exchange the OAuth code; returns the Asana user and stores the tokens encrypted. */
export async function exchangeCode(env: Env, code: string): Promise<{ userGid: string; name?: string }> {
  const tok = await tokenRequest({
    grant_type: 'authorization_code',
    client_id: env.ASANA_CLIENT_ID,
    client_secret: env.ASANA_CLIENT_SECRET,
    redirect_uri: redirectUri(env),
    code,
  });
  const userGid = tok.data?.gid ?? (tok.data?.id !== undefined ? String(tok.data.id) : undefined);
  if (!userGid) throw new Error('Asana token response has no user');
  await putSecretJson(env, `asana:${userGid}`, toStored(tok));
  return { userGid, name: tok.data?.name };
}

function toStored(tok: TokenResponse, previousRefresh?: string): AsanaTokens {
  return {
    access_token: tok.access_token,
    refresh_token: tok.refresh_token ?? previousRefresh,
    expires_at: Date.now() + (tok.expires_in ?? 3600) * 1000,
  };
}

/** A valid access token for the user, refreshed when it expires within a minute. */
export async function accessToken(env: Env, userGid: string): Promise<string | null> {
  const stored = await getSecretJson<AsanaTokens>(env, `asana:${userGid}`);
  if (!stored) return null;
  if (stored.expires_at - 60_000 > Date.now()) return stored.access_token;
  if (!stored.refresh_token) return null;
  const tok = await tokenRequest({
    grant_type: 'refresh_token',
    client_id: env.ASANA_CLIENT_ID,
    client_secret: env.ASANA_CLIENT_SECRET,
    redirect_uri: redirectUri(env),
    refresh_token: stored.refresh_token,
  });
  const next = toStored(tok, stored.refresh_token);
  await putSecretJson(env, `asana:${userGid}`, next);
  return next.access_token;
}

export class AsanaApi {
  constructor(private readonly token: string) {}

  private async req<T>(method: string, path: string, body?: BodyInit, json = true): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.token}`, Accept: 'application/json' };
    if (body !== undefined && json) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${API_BASE}${path}`, { method, headers, body });
    if (!res.ok) throw new Error(`Asana API ${method} ${path} returned ${res.status}`);
    return ((await res.json()) as { data: T }).data;
  }

  getTask(gid: string): Promise<{ gid: string; name?: string; notes?: string }> {
    return this.req('GET', `/tasks/${encodeURIComponent(gid)}?opt_fields=name,notes`);
  }

  addComment(taskGid: string, text: string): Promise<{ gid: string }> {
    return this.req('POST', `/tasks/${encodeURIComponent(taskGid)}/stories`, JSON.stringify({ data: { text } }));
  }

  /** External URL attachment: Asana then calls our widget endpoint for it. */
  attachUrl(taskGid: string, url: string, name: string): Promise<{ gid: string }> {
    const form = new FormData();
    form.set('parent', taskGid);
    form.set('url', url);
    form.set('name', name);
    form.set('resource_subtype', 'external');
    return this.req('POST', '/attachments', form, false);
  }

  createSubtask(taskGid: string, name: string, notes: string): Promise<{ gid: string; permalink_url?: string }> {
    return this.req(
      'POST',
      `/tasks/${encodeURIComponent(taskGid)}/subtasks?opt_fields=permalink_url`,
      JSON.stringify({ data: { name, notes } }),
    );
  }
}
