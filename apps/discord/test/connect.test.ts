import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { connectUrl } from '../src/connect';
import { loadKey } from '../src/keys';
import { API_KEY, GUILD, ORIGIN, USER, inDm, interaction, kv, makeEnv, manager, mockFetch, run, send, type Call } from './helpers';

let env: Env;
beforeEach(() => {
  env = makeEnv();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const meOk = (c: Call) => (c.url.endsWith('/api/v1/me') ? Response.json({ data: { credits: 1 } }) : undefined);
const linkFrom = (first: Awaited<ReturnType<typeof run>>) => first.data.components![0].components[0].url;
const open = async (url: string) => (await send(env, new Request(url))).res;
async function submit(url: string, apiKey: string) {
  const body = new URLSearchParams({ t: new URL(url).searchParams.get('t')!, api_key: apiKey });
  return (await send(env, new Request(`${ORIGIN}/connect`, { method: 'POST', body }))).res;
}

describe('/stalkchain connect', () => {
  it('for:server gives a manager a private link that stores the key for the server', async () => {
    const { byUrl } = mockFetch(meOk);
    const first = await run(env, interaction('connect', { for: 'server' }, manager));
    expect(first.data.flags).toBe(64);
    const res = await submit(linkFrom(first), ` ${API_KEY} `);
    expect(res.status).toBe(200);
    expect(byUrl('/api/v1/me')[0].headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    expect((await loadKey(env, `guild:${GUILD}`))?.apiKey).toBe(API_KEY);
    expect(await loadKey(env, `user:${USER}`)).toBeUndefined();
  });

  it('for:me works in a DM and stores the key for the user', async () => {
    mockFetch(meOk);
    await submit(linkFrom(await run(env, interaction('connect', { for: 'me' }, inDm))), API_KEY);
    expect((await loadKey(env, `user:${USER}`))?.apiKey).toBe(API_KEY);
  });

  it.each([
    ['without Manage Server', {}, 'Manage Server permission'],
    ['in a DM', inDm, 'Run this in the server'],
    ['where the app is not installed', { ...manager, authorizing_integration_owners: { '1': USER } }, 'not installed in this server'],
  ])('for:server is refused %s', async (_name, extra, message) => {
    const first = await run(env, interaction('connect', { for: 'server' }, extra));
    expect(first.data.embeds[0].description).toContain(message);
    expect(JSON.stringify(first)).not.toContain('/connect?t=');
  });
});

describe('connect page', () => {
  const link = (username = 'maya') => connectUrl(env, ORIGIN, `guild:${GUILD}`, username);

  it('answers 415 to a body that is not the form', async () => {
    const { res } = await send(env, new Request(`${ORIGIN}/connect`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }));
    expect(res.status).toBe(415);
  });

  it('names who made the link, escaped, and keeps the ticket out of caches, referrers and frames', async () => {
    const res = await open(await link('<b>eve</b>'));
    const text = await res.text();
    expect(text).toContain('@&lt;b&gt;eve&lt;/b&gt;');
    expect(text).not.toContain('<b>eve</b>');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('expires after 10 minutes, for opening and submitting', async () => {
    const url = await link();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60_000 + 1);
    expect((await open(url)).status).toBe(410);
    expect((await submit(url, API_KEY)).status).toBe(410);
    expect(kv(env).store.size).toBe(0);
  });

  it('rejects a changed or missing ticket', async () => {
    const url = await link();
    expect((await open(url.replace(/t=v1.{10}/, 't=v1%3AAAAAAAA'))).status).toBe(410);
    expect((await open(`${ORIGIN}/connect`)).status).toBe(410);
  });

  it('rejects a stored key pasted in as a ticket', async () => {
    const { saveKey } = await import('../src/keys');
    await saveKey(env, 'user:1', API_KEY);
    const sealed = JSON.parse(kv(env).store.get('user:1')!).apiKeyEnc;
    expect((await open(`${ORIGIN}/connect?t=${encodeURIComponent(sealed)}`)).status).toBe(410);
  });

  it.each([
    ['a malformed key', 'hello', undefined, 'start with sc_'],
    ['a rejected key', API_KEY, 401, 'did not accept this key'],
    ['an outage', API_KEY, 503, 'Could not reach StalkChain'],
  ])('shows an error for %s and stores nothing', async (_name, key, status, message) => {
    mockFetch(() => (status ? new Response('{}', { status }) : undefined));
    const res = await submit(await link(), key);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(message);
    expect(kv(env).store.size).toBe(0);
  });
});

describe('public routes', () => {
  it.each([
    ['/', 200, 'Add to Discord'],
    ['/setup', 200, 'id="support"'],
    ['/health', 200, 'ok'],
    ['/nope', 404, 'Not found'],
  ])('GET %s', async (path, status, text) => {
    const res = await open(`${ORIGIN}${path}`);
    expect(res.status).toBe(status);
    expect(await res.text()).toContain(text);
  });

  it('GET /install goes to Discord’s install page', async () => {
    const res = await open(`${ORIGIN}/install`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://discord.com/oauth2/authorize?client_id=700000000000000001');
  });
});
