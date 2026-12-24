import { vi } from 'vitest';
import type { Env } from '../src/env';
import type { Interaction } from '../src/interactions';
import type { Message } from '../src/messages';
import worker from '../src/index';

export const API_KEY = 'sc_test_key_1234567890abcd';
export const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
export const EVM = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const GUILD = '900000000000000001';
export const USER = '800000000000000001';
export const ORIGIN = 'https://discord.stalkchain.com';
export const MANAGE_GUILD = '32';

/** In-memory KVNamespace with the subset of the API the app uses. */
export class MemoryKV {
  store = new Map<string, string>();
  ttl = new Map<string, number | undefined>();
  async get(key: string, type?: 'text' | 'json') {
    const v = this.store.get(key);
    return v === undefined ? null : type === 'json' ? JSON.parse(v) : v;
  }
  async put(key: string, value: string, options?: { expirationTtl?: number }) {
    this.store.set(key, value);
    this.ttl.set(key, options?.expirationTtl);
  }
  async delete(key: string) {
    this.store.delete(key);
  }
}

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const newKeyPair = async () => (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const discordKeys = await newKeyPair();
const otherKeys = await newKeyPair();
const publicKeyHex = hex((await crypto.subtle.exportKey('raw', discordKeys.publicKey)) as ArrayBuffer);

export function makeEnv(): Env {
  return {
    DISCORD_APPLICATION_ID: '700000000000000001',
    DISCORD_PUBLIC_KEY: publicKeyHex,
    STALKCHAIN_KEYS: new MemoryKV() as unknown as KVNamespace,
    // 32 bytes of 0x01, base64.
    SETTINGS_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Array(32).fill(1))),
    STALKCHAIN_BASE_URL: 'https://data.stalkchain.com',
  };
}

export const kv = (env: Env) => env.STALKCHAIN_KEYS as unknown as MemoryKV;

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

export async function signedRequest(
  path: string,
  payload: unknown,
  opts: { wrongKey?: boolean; tamper?: boolean; headers?: (h: Record<string, string>) => void } = {},
): Promise<Request> {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = (opts.wrongKey ? otherKeys : discordKeys).privateKey;
  const signature = hex(await crypto.subtle.sign({ name: 'Ed25519' }, key, new TextEncoder().encode(timestamp + body)));
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-signature-ed25519': signature, 'x-signature-timestamp': timestamp };
  opts.headers?.(headers);
  return new Request(`${ORIGIN}${path}`, { method: 'POST', headers, body: opts.tamper ? `${body} ` : body });
}

export async function send(env: Env, request: Request) {
  const ctx = new TestCtx();
  const res = await worker.fetch(request, env, ctx as unknown as ExecutionContext);
  return { res, settle: () => ctx.settle() };
}

export function interaction(sub: string, options: Record<string, string | number | boolean> = {}, extra: Partial<Interaction> = {}): Interaction {
  return {
    type: 2,
    application_id: '700000000000000001',
    token: 'interaction-token',
    guild_id: GUILD,
    member: { user: { id: USER, username: 'maya' }, permissions: '0' },
    authorizing_integration_owners: { '0': GUILD },
    data: { name: 'stalkchain', options: [{ name: sub, options: Object.entries(options).map(([name, value]) => ({ name, value })) }] },
    ...extra,
  };
}

export const manager: Partial<Interaction> = { member: { user: { id: USER, username: 'maya' }, permissions: MANAGE_GUILD } };
export const inDm: Partial<Interaction> = {
  guild_id: undefined,
  member: undefined,
  user: { id: USER, username: 'maya' },
  authorizing_integration_owners: { '1': USER },
};

/** Sends a command and returns the first response plus the message the user ends up seeing. */
export async function run(env: Env, i: Interaction) {
  const { res, settle } = await send(env, await signedRequest('/interactions', i));
  const first = (await res.json()) as { type: number; data: Message & { flags?: number } };
  await settle();
  return first;
}

export interface Call {
  url: string;
  method: string;
  headers: Headers;
  json?: any;
}

/** Replaces global fetch: records every call and answers from `route`; Discord edits succeed by default. */
export function mockFetch(route: (call: Call) => Response | undefined = () => undefined) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const call: Call = { url: input, method: init?.method ?? 'GET', headers: new Headers(init?.headers), json: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const res = route(call);
    if (res) return res;
    if (call.url.startsWith('https://discord.com/api/')) return new Response('{}');
    throw new Error(`Unmocked fetch: ${call.method} ${call.url}`);
  });
  const byUrl = (part: string) => calls.filter((c) => c.url.includes(part));
  return { calls, byUrl, answer: () => byUrl('/messages/@original').at(-1)?.json as Message };
}

export const tool = (name: string, data: unknown, charged = 250) => (c: Call) =>
  c.url === `https://data.stalkchain.com/api/v1/tools/${name}` ? Response.json({ data, credits: { charged } }) : undefined;

export const apiError = (status: number, message = 'nope') => (c: Call) =>
  c.url.startsWith('https://data.stalkchain.com/') ? Response.json({ error: { code: 'x', message } }, { status }) : undefined;
