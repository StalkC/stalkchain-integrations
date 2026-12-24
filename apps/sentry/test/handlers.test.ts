import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { encryptSecret, sha256Hex } from '../src/crypto';
import { handle } from '../src/index';
import { DEFAULT_SETTINGS, type Installation } from '../src/store';
import {
  ENCRYPTION_KEY, FUNDING, INSTALL, MINT, RISKY_LIQUIDITY, RISKY_ONCHAIN, RISKY_QUALITY, USER_KEY, WALLET,
  makeCtx, makeEnv, mockFetch, signedRequest, tool, type Recorded,
} from './helpers';

const NOW = Date.parse('2026-12-17T12:00:00Z');
// The Sentry client compares token expiry with the real clock, so the fixtures need it pinned too.
beforeAll(() => void vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
afterAll(() => void vi.useRealTimers());
const ISSUE = '1117540176';
const MANAGE = 'manage-token-abc';

async function installed(env: ReturnType<typeof makeEnv>, over: Partial<Installation> = {}) {
  const inst: Installation = {
    uuid: INSTALL,
    orgSlug: 'acme',
    apiBase: 'https://sentry.io',
    token: 'sentry-token',
    refreshToken: 'sentry-refresh',
    expiresAt: '2026-12-17T20:00:00Z',
    stalkchainKey: await encryptSecret(USER_KEY, ENCRYPTION_KEY),
    manageTokenHash: await sha256Hex(MANAGE),
    settings: { ...DEFAULT_SETTINGS },
    createdAt: '2026-12-17T00:00:00Z',
    ...over,
  };
  await env.STORE.put(`inst:${INSTALL}`, JSON.stringify(inst));
  return inst;
}

const sentryRoute = (method: string, path: string, body: unknown, status = 200) => (r: Recorded) =>
  r.method === method && r.url.startsWith(`https://sentry.io${path}`) ? { status, body } : undefined;

const latestEvent = { id: 'e1', tags: [{ key: 'token.mint', value: MINT }, { key: 'wallet', value: WALLET }], contexts: {}, entries: [] };

const stalkchainTools = [
  tool('stalkchain_token_onchain', RISKY_ONCHAIN),
  tool('stalkchain_token_quality', RISKY_QUALITY),
  tool('stalkchain_token_liquidity', RISKY_LIQUIDITY),
  tool('stalkchain_wallet_funding', FUNDING),
];

/** Every StalkChain call must be a read-only research tool on the user's own key. */
function assertStalkChainCalls(calls: Recorded[]) {
  const sc = calls.filter((c) => c.url.startsWith('https://data.stalkchain.com'));
  for (const c of sc) {
    expect(c.headers.authorization).toBe(`Bearer ${USER_KEY}`);
    expect(c.url).not.toMatch(/agent_|_buy|_sell|order/);
  }
  return sc;
}

describe('install flow', () => {
  it('exchanges the grant code, then asks for the StalkChain key', async () => {
    const env = makeEnv();
    const { fetch, calls } = mockFetch([sentryRoute('POST', `/api/0/sentry-app-installations/${INSTALL}/authorizations/`, { token: 't1', refreshToken: 'r1', expiresAt: '2026-12-17T20:00:00Z' })]);
    const res = await handle(new Request(`https://worker.test/setup?code=grant123&installationId=${INSTALL}&orgSlug=acme`), env, makeCtx().ctx, { fetch, now: () => NOW });
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain('Finish connecting StalkChain');
    expect(page).toContain('name="apiKey"');
    expect(calls[0]!.body).toEqual({ grant_type: 'authorization_code', code: 'grant123', client_id: 'test-client-id', client_secret: 'test-client-secret' });
    const rec = JSON.parse(env.STORE.data.get(`inst:${INSTALL}`)!);
    expect(rec).toMatchObject({ orgSlug: 'acme', token: 't1', refreshToken: 'r1', stalkchainKey: null });
  });

  it('refuses a setup visit with a bad code', async () => {
    const env = makeEnv();
    const { fetch } = mockFetch([sentryRoute('POST', '/api/0/sentry-app-installations/', { detail: 'bad code' }, 401)]);
    const res = await handle(new Request(`https://worker.test/setup?code=x&installationId=${INSTALL}&orgSlug=acme`), env, makeCtx().ctx, { fetch, now: () => NOW });
    expect(res.status).toBe(400);
    expect(env.STORE.data.size).toBe(0);
  });

  it('checks the key with StalkChain, stores it encrypted and verifies the install', async () => {
    const env = makeEnv();
    await installed(env, { stalkchainKey: null });
    const { fetch, calls } = mockFetch([
      (r) => (r.url === 'https://data.stalkchain.com/api/v1/me' ? { body: { credits: { remaining: 42_000 } } } : undefined),
      sentryRoute('PUT', `/api/0/sentry-app-installations/${INSTALL}/`, { status: 'installed' }),
    ]);
    const form = new URLSearchParams({ installation: INSTALL, token: MANAGE, apiKey: USER_KEY, autoEnrich: '1', wallets: '1', maxAddresses: '2', extraKeys: 'order.mint=token' });
    const res = await handle(new Request('https://worker.test/settings', { method: 'POST', body: form }), env, makeCtx().ctx, { fetch, now: () => NOW });
    const page = await res.text();
    expect(res.status).toBe(200);
    expect(page).toContain('StalkChain is connected');
    expect(page).toContain('42,000 credits');
    expect(page).toContain(`https://worker.test/settings?installation=${INSTALL}&amp;token=${MANAGE}`);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(['GET https://data.stalkchain.com/api/v1/me', `PUT https://sentry.io/api/0/sentry-app-installations/${INSTALL}/`]);
    expect(calls[1]!.headers.authorization).toBe('Bearer sentry-token');
    const raw = env.STORE.data.get(`inst:${INSTALL}`)!;
    expect(raw).not.toContain(USER_KEY);
    expect(JSON.parse(raw).settings).toEqual({ autoEnrich: true, deployer: false, wallets: true, scanMessages: false, extraKeys: 'order.mint=token', maxAddresses: 2 });
  });

  it('rejects a key StalkChain refuses, and a wrong settings token', async () => {
    const env = makeEnv();
    await installed(env, { stalkchainKey: null });
    const { fetch } = mockFetch([(r) => (r.url.endsWith('/api/v1/me') ? { status: 401, body: { error: { code: 'unauthorized', message: 'bad key' } } } : undefined)]);
    const post = (token: string) => new Request('https://worker.test/settings', { method: 'POST', body: new URLSearchParams({ installation: INSTALL, token, apiKey: 'sc_wrongwrongwrong' }) });
    const res = await handle(post(MANAGE), env, makeCtx().ctx, { fetch, now: () => NOW });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('StalkChain rejected this key');
    expect((await handle(post('guess'), env, makeCtx().ctx, { fetch, now: () => NOW })).status).toBe(403);
    expect((await handle(new Request(`https://worker.test/settings?installation=${INSTALL}&token=guess`), env, makeCtx().ctx, { fetch, now: () => NOW })).status).toBe(403);
  });

  it('forgets everything on installation.deleted', async () => {
    const env = makeEnv();
    await installed(env);
    const req = signedRequest('/webhook', { action: 'deleted', installation: { uuid: INSTALL }, data: { installation: { uuid: INSTALL } } }, 'sentry-hook-signature', { 'sentry-hook-resource': 'installation' });
    expect((await handle(req, env, makeCtx().ctx, { fetch: mockFetch([]).fetch, now: () => NOW })).status).toBe(200);
    expect(env.STORE.data.has(`inst:${INSTALL}`)).toBe(false);
  });
});

describe('issue.created webhook', () => {
  const payload = { action: 'created', installation: { uuid: INSTALL }, data: { issue: { id: ISSUE, url: `https://sentry.io/api/0/organizations/acme/issues/${ISSUE}/` } } };

  it('reads the latest event, checks its mint and wallet, and comments on the issue', async () => {
    const env = makeEnv();
    await installed(env);
    const { fetch, calls } = mockFetch([
      sentryRoute('GET', `/api/0/organizations/acme/issues/${ISSUE}/events/latest/`, latestEvent),
      sentryRoute('POST', `/api/0/organizations/acme/issues/${ISSUE}/notes/`, { id: '4' }),
      ...stalkchainTools,
    ]);
    const { ctx, settle } = makeCtx();
    const res = await handle(signedRequest('/webhook', payload, 'sentry-hook-signature', { 'sentry-hook-resource': 'issue' }), env, ctx, { fetch, now: () => NOW });
    expect(res.status).toBe(200);
    await settle();
    const sc = assertStalkChainCalls(calls);
    expect(sc.map((c) => c.url.split('/').pop()).sort()).toEqual(['stalkchain_token_liquidity', 'stalkchain_token_onchain', 'stalkchain_token_quality', 'stalkchain_wallet_funding']);
    for (const c of sc) expect(c.headers['idempotency-key']).toMatch(/^[0-9a-f]{48}$/);
    const note = calls.find((c) => c.url.endsWith('/notes/'))!;
    expect(note.headers.authorization).toBe('Bearer sentry-token');
    const text = (note.body as { text: string }).text;
    expect(text).toContain('**StalkChain on-chain context**');
    expect(text).toContain('HIGH: Freeze authority is live');
    expect(text).toContain('HIGH: Fresh wallet: first seen 2 hours ago.');
    expect(text).toContain('found in tag token.mint');

    // Sentry retries and repeat webhooks do not comment twice or spend again.
    const again = makeCtx();
    await handle(signedRequest('/webhook', payload, 'sentry-hook-signature', { 'sentry-hook-resource': 'issue' }), env, again.ctx, { fetch, now: () => NOW });
    await again.settle();
    expect(calls.filter((c) => c.url.endsWith('/notes/'))).toHaveLength(1);
    expect(calls.filter((c) => c.url.startsWith('https://data.stalkchain.com'))).toHaveLength(4);
  });

  it('does nothing when auto-enrich is off or setup is unfinished', async () => {
    for (const over of [{ settings: { ...DEFAULT_SETTINGS, autoEnrich: false } }, { stalkchainKey: null }]) {
      const env = makeEnv();
      await installed(env, over);
      const { fetch, calls } = mockFetch([]);
      const { ctx, settle } = makeCtx();
      const res = await handle(signedRequest('/webhook', payload, 'sentry-hook-signature', { 'sentry-hook-resource': 'issue' }), env, ctx, { fetch, now: () => NOW });
      await settle();
      expect(res.status).toBe(200);
      expect(calls).toHaveLength(0);
    }
  });

  it('skips issues whose event carries no address, without spending credits', async () => {
    const env = makeEnv();
    await installed(env);
    const { fetch, calls } = mockFetch([sentryRoute('GET', '/api/0/organizations/acme/issues/', { tags: [{ key: 'browser', value: 'Chrome' }] })]);
    const { ctx, settle } = makeCtx();
    await handle(signedRequest('/webhook', payload, 'sentry-hook-signature', { 'sentry-hook-resource': 'issue' }), env, ctx, { fetch, now: () => NOW });
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['GET']);
  });

  it('refreshes an expired Sentry token with a JWT before calling the API', async () => {
    const env = makeEnv();
    await installed(env, { expiresAt: '2026-12-17T12:01:00Z' });
    const { fetch, calls } = mockFetch([
      sentryRoute('POST', `/api/0/sentry-app-installations/${INSTALL}/authorizations/`, { token: 'fresh', refreshToken: 'r2', expiresAt: '2026-12-17T20:00:00Z' }),
      sentryRoute('GET', '/api/0/organizations/acme/issues/', { tags: [] }),
    ]);
    const { ctx, settle } = makeCtx();
    await handle(signedRequest('/webhook', payload, 'sentry-hook-signature', { 'sentry-hook-resource': 'issue' }), env, ctx, { fetch, now: () => NOW });
    await settle();
    expect(calls[0]!.body).toEqual({ grant_type: 'urn:sentry:params:oauth:grant-type:jwt-bearer' });
    expect(calls[0]!.headers.authorization).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(calls[1]!.headers.authorization).toBe('Bearer fresh');
    expect(JSON.parse(env.STORE.data.get(`inst:${INSTALL}`)!).token).toBe('fresh');
  });
});

describe('alert-rule action', () => {
  const alert = (settings: Array<{ name: string; value: string }>) => ({
    action: 'triggered',
    installation: { uuid: INSTALL },
    data: {
      event: { issue_id: ISSUE, issue_url: `https://de.sentry.io/api/0/issues/${ISSUE}/`, tags: [['token.mint', MINT], ['wallet', WALLET]], user: { id: 'not-a-wallet' } },
      triggered_rule: 'Swap failures',
      issue_alert: { title: 'Swap failures', settings },
    },
  });

  it('uses the event in the alert payload and the action settings (wallets only)', async () => {
    const env = makeEnv();
    await installed(env);
    const { fetch, calls } = mockFetch([
      (r) => (r.method === 'POST' && r.url === `https://de.sentry.io/api/0/organizations/acme/issues/${ISSUE}/notes/` ? { body: { id: '5' } } : undefined),
      ...stalkchainTools,
    ]);
    const { ctx, settle } = makeCtx();
    await handle(signedRequest('/webhook', alert([{ name: 'checks', value: 'wallet' }]), 'sentry-hook-signature', { 'sentry-hook-resource': 'event_alert' }), env, ctx, { fetch, now: () => NOW });
    await settle();
    expect(assertStalkChainCalls(calls).map((c) => c.url.split('/').pop())).toEqual(['stalkchain_wallet_funding']);
    expect(calls.some((c) => c.url.startsWith('https://de.sentry.io/') && c.url.endsWith('/notes/'))).toBe(true);
    expect(JSON.parse(env.STORE.data.get(`inst:${INSTALL}`)!).apiBase).toBe('https://de.sentry.io');
  });

  it('validates the action settings when the rule is saved', async () => {
    const env = makeEnv();
    await installed(env, { stalkchainKey: null });
    const deps = { fetch: mockFetch([]).fetch, now: () => NOW };
    const res = await handle(signedRequest('/sentry/alert-action', { installationId: INSTALL, fields: [{ name: 'checks', value: 'token' }] }, 'sentry-app-signature'), env, makeCtx().ctx, deps);
    expect(res.status).toBe(400);
    expect((await res.json()) as { message: string }).toMatchObject({ message: expect.stringContaining('no API key yet') });

    await installed(env);
    const ok = await handle(signedRequest('/sentry/alert-action', { installationId: INSTALL, fields: [{ name: 'checks', value: 'token' }] }, 'sentry-app-signature'), env, makeCtx().ctx, deps);
    expect(ok.status).toBe(200);
    const bad = await handle(signedRequest('/sentry/alert-action', { installationId: INSTALL, fields: [{ name: 'extra_keys', value: 'foo' }] }, 'sentry-app-signature'), env, makeCtx().ctx, deps);
    expect(bad.status).toBe(400);
  });
});

describe('issue link', () => {
  it('create: checks the addresses on the issue and links a report page', async () => {
    const env = makeEnv();
    await installed(env);
    const { fetch, calls } = mockFetch([
      sentryRoute('GET', `/api/0/organizations/acme/issues/${ISSUE}/events/latest/`, latestEvent),
      sentryRoute('POST', `/api/0/organizations/acme/issues/${ISSUE}/notes/`, { id: '6' }),
      ...stalkchainTools,
    ]);
    const { ctx, settle } = makeCtx();
    const body = { fields: { checks: 'token' }, installationId: INSTALL, issueId: ISSUE, webUrl: `https://acme.sentry.io/issues/${ISSUE}/`, project: { slug: 'web', id: '1' }, actor: { type: 'user', name: 'Dev', id: '1' } };
    const res = await handle(signedRequest('/sentry/issue-link/create', body, 'sentry-app-signature'), env, ctx, { fetch, now: () => NOW });
    await settle();
    expect(res.status).toBe(200);
    const link = (await res.json()) as { webUrl: string; project: string; identifier: string };
    expect(link.project).toBe('StalkChain');
    expect(link.identifier).toBe('7GCi…W2hr');
    expect(link.webUrl).toMatch(/^https:\/\/worker\.test\/r\/[\w-]{22}$/);
    expect(assertStalkChainCalls(calls).map((c) => c.url.split('/').pop()).sort()).toEqual(['stalkchain_token_liquidity', 'stalkchain_token_onchain', 'stalkchain_token_quality']);

    const page = await handle(new Request(link.webUrl), env, makeCtx().ctx, { fetch, now: () => NOW });
    const html = await page.text();
    expect(html).toContain('$RUG (Rug Coin)');
    expect(html).toContain('Freeze authority is live');
    expect(html).toContain(`https://acme.sentry.io/issues/${ISSUE}/`);
    expect(calls.some((c) => c.url.endsWith('/notes/'))).toBe(true);
  });

  it('link: requires an address', async () => {
    const env = makeEnv();
    await installed(env);
    const res = await handle(signedRequest('/sentry/issue-link/link', { fields: { address: 'hello', role: 'unknown' }, installationId: INSTALL, issueId: ISSUE }, 'sentry-app-signature'), env, makeCtx().ctx, { fetch: mockFetch([]).fetch, now: () => NOW });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message: 'Enter a Solana token mint or wallet address.' });
  });

  it('unknown report ids are 404', async () => {
    const res = await handle(new Request('https://worker.test/r/AAAAAAAAAAAAAAAAAAAAAA'), makeEnv(), makeCtx().ctx, { fetch: mockFetch([]).fetch, now: () => NOW });
    expect(res.status).toBe(404);
  });
});
