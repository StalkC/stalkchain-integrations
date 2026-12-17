import { vi } from 'vitest';
import { KVInstallationStore } from 'slack-cloudflare-workers';
import type { Env } from '../src/env';

export const SIGNING_SECRET = 'test-signing-secret';
export const TEAM = 'T0TEAM';
export const ADMIN = 'U0ADMIN';
export const MEMBER = 'U0MEMBER';
export const INSTALLER = 'U0INSTALLER';
export const BOT_TOKEN = 'xoxb-test-bot-token';
export const API_KEY = 'sc_test_key_1234567890abcd';
export const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
export const EVM = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const RESPONSE_URL = 'https://hooks.slack.com/commands/T0TEAM/1/abc';

/** In-memory KVNamespace with the subset of the API the app uses. */
export class MemoryKV {
  store = new Map<string, string>();
  async get(key: string, type?: 'text' | 'json' | { type?: string }) {
    const v = this.store.get(key);
    if (v === undefined) return null;
    const t = typeof type === 'string' ? type : type?.type;
    return t === 'json' ? JSON.parse(v) : v;
  }
  async put(key: string, value: string) {
    this.store.set(key, value);
  }
  async delete(key: string) {
    this.store.delete(key);
  }
  async list({ prefix = '' }: { prefix?: string; cursor?: string } = {}) {
    const keys = [...this.store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name }));
    return { keys, list_complete: true, cursor: '' };
  }
}

export function makeEnv(): Env {
  return {
    SLACK_CLIENT_ID: '111.222',
    SLACK_CLIENT_SECRET: 'client-secret',
    SLACK_SIGNING_SECRET: SIGNING_SECRET,
    SLACK_BOT_SCOPES: 'commands,chat:write,chat:write.public,links:read,links:write,users:read',
    SLACK_LOGGING_LEVEL: 'ERROR',
    SLACK_INSTALLATIONS: new MemoryKV() as unknown as KVNamespace,
    SLACK_OAUTH_STATES: new MemoryKV() as unknown as KVNamespace,
    TEAM_SETTINGS: new MemoryKV() as unknown as KVNamespace,
    // 32 bytes of 0x01, base64.
    SETTINGS_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Array(32).fill(1))),
    STALKCHAIN_BASE_URL: 'https://data.stalkchain.com',
  } as Env;
}

export async function installTeam(env: Env): Promise<void> {
  await new KVInstallationStore(env, env.SLACK_INSTALLATIONS).save({
    app_id: 'A0APP',
    team_id: TEAM,
    user_id: INSTALLER,
    bot_token: BOT_TOKEN,
    bot_user_id: 'U0BOT',
    bot_scopes: env.SLACK_BOT_SCOPES.split(','),
  });
}

export class TestCtx {
  promises: Promise<unknown>[] = [];
  waitUntil(p: Promise<unknown>) {
    this.promises.push(p);
  }
  passThroughOnException() {}
  props = {};
  async settle() {
    while (this.promises.length) await Promise.all(this.promises.splice(0));
  }
}

export interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: string;
  json?: any;
  form?: Record<string, any>;
}

type Route = (call: Call) => Response | Promise<Response> | undefined;

/** Replaces global fetch: records every call and answers from `routes`, else from Slack/StalkChain defaults. */
export function mockFetch(routes: Route[] = []) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const body = req.method === 'GET' ? '' : await req.text();
    const call: Call = { url: req.url, method: req.method, headers: req.headers, body };
    try {
      call.json = JSON.parse(body);
    } catch {
      /* not JSON */
    }
    if ((req.headers.get('content-type') ?? '').includes('x-www-form-urlencoded')) {
      call.form = {};
      for (const [k, v] of new URLSearchParams(body)) {
        // Slack's client JSON-encodes object params (blocks, view, unfurls).
        call.form[k] = /^[[{]/.test(v) ? JSON.parse(v) : v;
      }
    }
    calls.push(call);
    for (const r of routes) {
      const res = await r(call);
      if (res) return res;
    }
    if (call.url.startsWith('https://slack.com/api/')) return slackDefault(call);
    if (call.url.startsWith('https://hooks.slack.com/')) return new Response('ok');
    throw new Error(`Unmocked fetch: ${call.method} ${call.url}`);
  });
  vi.stubGlobal('fetch', fn);
  const byUrl = (part: string) => calls.filter((c) => c.url.includes(part));
  return { calls, byUrl };
}

function slackDefault(call: Call): Response {
  const method = call.url.split('/api/')[1];
  const json = (o: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json', ...headers } });
  if (method === 'auth.test') {
    return json({ ok: true, team_id: TEAM, user_id: 'U0BOT', bot_id: 'B0BOT' }, { 'x-oauth-scopes': 'commands,chat:write' });
  }
  if (method === 'users.info') {
    const user = call.form?.user;
    return json({ ok: true, user: { id: user, is_admin: user === ADMIN } });
  }
  return json({ ok: true, ts: '1700000000.000100', channel: 'C0ALERTS' });
}

export function stalkchainJson(data: unknown, charged = 250) {
  return new Response(JSON.stringify({ data, credits: { charged, remaining: 99_000 }, meta: { tool: 'x', generatedAt: '', durationMs: 1 } }), {
    headers: { 'content-type': 'application/json' },
  });
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function signedRequest(
  body: string,
  contentType: string,
  opts: { secret?: string; timestamp?: number; tamper?: boolean; omitSignature?: boolean } = {},
): Promise<Request> {
  const ts = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  const sig = `v0=${await hmacHex(opts.secret ?? SIGNING_SECRET, `v0:${ts}:${body}`)}`;
  const headers: Record<string, string> = { 'content-type': contentType, 'x-slack-request-timestamp': ts };
  if (!opts.omitSignature) headers['x-slack-signature'] = sig;
  return new Request('https://slack.stalkchain.com/slack/events', {
    method: 'POST',
    headers,
    body: opts.tamper ? body.replace(/.$/, 'X') : body,
  });
}

export function slashCommand(text: string, user = MEMBER) {
  return new URLSearchParams({
    token: 'legacy',
    team_id: TEAM,
    team_domain: 'acme',
    channel_id: 'C0CHAN',
    channel_name: 'research',
    user_id: user,
    user_name: 'someone',
    command: '/stalkchain',
    text,
    api_app_id: 'A0APP',
    response_url: RESPONSE_URL,
    trigger_id: '123.456.abc',
  }).toString();
}

export function eventBody(event: Record<string, unknown>) {
  return JSON.stringify({
    token: 'legacy',
    team_id: TEAM,
    api_app_id: 'A0APP',
    type: 'event_callback',
    event_id: `Ev${Math.random().toString(36).slice(2)}`,
    event_time: Math.floor(Date.now() / 1000),
    authorizations: [{ team_id: TEAM, user_id: 'U0BOT', is_bot: true, is_enterprise_install: false }],
    event,
  });
}

export function interactionBody(payload: Record<string, unknown>) {
  return new URLSearchParams({
    payload: JSON.stringify({ api_app_id: 'A0APP', team: { id: TEAM, domain: 'acme' }, token: 'legacy', ...payload }),
  }).toString();
}

export const FORM = 'application/x-www-form-urlencoded';
export const JSON_TYPE = 'application/json';
