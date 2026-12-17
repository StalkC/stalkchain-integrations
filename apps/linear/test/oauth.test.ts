import { describe, expect, it } from 'vitest';
import { handle } from '../src/app';
import { csrfToken, signSession } from '../src/crypto';
import { accessTokenFor, authorizeUrl, TOKEN_URL } from '../src/oauth';
import { fakeLinear, makeCtx, makeDeps, makeEnv, mockFetch, seedOrg } from './helpers';

const TOKENS = { access_token: 'lin_new_access', refresh_token: 'lin_new_refresh', expires_in: 86399, scope: 'read write', token_type: 'Bearer' };

function tokenEndpoint(status = 200, sent: URLSearchParams[] = []) {
  return (url: string, init?: RequestInit) => {
    if (url !== TOKEN_URL && !url.endsWith('/oauth/revoke')) return undefined;
    if (url.endsWith('/oauth/revoke')) return new Response(null, { status: 200 });
    sent.push(new URLSearchParams(String(init?.body)));
    return status === 200 ? Response.json(TOKENS) : Response.json({ error: 'invalid_grant' }, { status });
  };
}

describe('OAuth install', () => {
  it('builds the authorize URL with app actor, scopes and state', () => {
    const u = new URL(authorizeUrl(makeEnv(), 'st8'));
    expect(u.origin + u.pathname).toBe('https://linear.app/oauth/authorize');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      client_id: 'client-id',
      redirect_uri: 'https://linear.example.workers.dev/oauth/callback',
      response_type: 'code',
      scope: 'read,write',
      state: 'st8',
      actor: 'app',
    });
  });

  it('runs start -> callback, stores the workspace and opens settings', async () => {
    const env = makeEnv();
    const { ops } = fakeLinear();
    const sent: URLSearchParams[] = [];
    const deps = makeDeps(env, ops, mockFetch({}, tokenEndpoint(200, sent)).fn);
    const { ctx } = makeCtx();

    const start = await handle(new Request('https://w.dev/oauth/start'), deps, ctx);
    expect(start.status).toBe(302);
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;

    const cb = await handle(new Request(`https://w.dev/oauth/callback?code=abc&state=${state}`), deps, ctx);
    expect(cb.status).toBe(302);
    expect(cb.headers.get('location')).toBe('/settings');
    expect(cb.headers.get('set-cookie')).toMatch(/^sc_linear=org-1\.\d+\.[0-9a-f]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
    expect(Object.fromEntries(sent[0]!)).toMatchObject({ grant_type: 'authorization_code', code: 'abc', client_secret: 'client-secret' });

    const org = (await deps.store.getOrg('org-1'))!;
    expect(org).toMatchObject({ orgName: 'Acme Research', accessToken: 'lin_new_access', refreshToken: 'lin_new_refresh', appUserId: 'app-user', enrich: true });
    expect(org.ingestToken.length).toBeGreaterThan(30);

    // State is single use.
    const replay = await handle(new Request(`https://w.dev/oauth/callback?code=abc&state=${state}`), deps, ctx);
    expect(replay.status).toBe(400);
  });

  it('rejects an unknown state', async () => {
    const deps = makeDeps(makeEnv(), fakeLinear().ops, mockFetch().fn);
    const res = await handle(new Request('https://w.dev/oauth/callback?code=abc&state=forged'), deps, makeCtx().ctx);
    expect(res.status).toBe(400);
  });
});

describe('token refresh', () => {
  it('keeps a fresh token and refreshes one about to expire', async () => {
    const env = makeEnv();
    const sent: URLSearchParams[] = [];
    const f = mockFetch({}, tokenEndpoint(200, sent));
    const deps = makeDeps(env, fakeLinear().ops, f.fn);
    const org = await seedOrg(deps);
    expect(await accessTokenFor(env, deps.store, org, f.fn)).toBe('lin_access');
    expect(sent).toHaveLength(0);

    org.expiresAt = Date.now() + 60_000;
    expect(await accessTokenFor(env, deps.store, org, f.fn)).toBe('lin_new_access');
    expect(Object.fromEntries(sent[0]!)).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'lin_refresh' });
    expect((await deps.store.getOrg('org-1'))!.refreshToken).toBe('lin_new_refresh');
  });

  it('marks the workspace for reinstall when Linear rejects the refresh token', async () => {
    const env = makeEnv();
    const f = mockFetch({}, tokenEndpoint(400));
    const deps = makeDeps(env, fakeLinear().ops, f.fn);
    const org = await seedOrg(deps, { expiresAt: Date.now() - 1 });
    expect(await accessTokenFor(env, deps.store, org, f.fn)).toBeNull();
    expect((await deps.store.getOrg('org-1'))!.needsReauth).toBe(true);
  });
});

describe('settings', () => {
  async function setup() {
    const env = makeEnv();
    const { ops, calls } = fakeLinear();
    const f = mockFetch({}, tokenEndpoint());
    const deps = makeDeps(env, ops, f.fn);
    await seedOrg(deps, { teamId: undefined, teamName: undefined }, null);
    const cookie = `sc_linear=${await signSession('org-1', env.SESSION_SECRET)}`;
    const csrf = await csrfToken('org-1', env.SESSION_SECRET);
    const post = (fields: Record<string, string>, path = '/settings') =>
      handle(new Request(`https://w.dev${path}`, { method: 'POST', headers: { cookie }, body: new URLSearchParams(fields) }), deps, makeCtx().ctx);
    return { env, deps, calls, f, cookie, csrf, post };
  }

  it('sends visitors without a session to OAuth', async () => {
    const { deps } = await setup();
    const res = await handle(new Request('https://w.dev/settings'), deps, makeCtx().ctx);
    expect(res.headers.get('location')).toBe('/oauth/start');
  });

  it('renders teams and the ingest URL, escaping workspace names', async () => {
    const { deps, cookie } = await setup();
    const org = (await deps.store.getOrg('org-1'))!;
    org.orgName = '<script>x</script>';
    await deps.store.putOrg(org);
    const html = await (await handle(new Request('https://w.dev/settings', { headers: { cookie } }), deps, makeCtx().ctx)).text();
    expect(html).toContain('Research (RES)');
    expect(html).toContain('https://linear.example.workers.dev/alerts/org-1');
    expect(html).not.toContain('<script>x</script>');
  });

  it('refuses a POST without the CSRF token', async () => {
    const { post } = await setup();
    expect((await post({ teamId: 'team-1' })).status).toBe(403);
  });

  it('checks the key with StalkChain, stores it encrypted and sets up the label', async () => {
    const { deps, calls, f, post, csrf } = await setup();
    const bad = await post({ csrf, apiKey: 'sc_wrongkey999', teamId: 'team-1' });
    expect(await bad.text()).toContain('StalkChain rejected that key');

    const res = await post({ csrf, apiKey: 'sc_validkey123', teamId: 'team-2', enrich: 'on', feedEnabled: 'on', feedType: 'buy', feedChain: 'nope', feedMinUsd: '500' });
    expect(await res.text()).toContain('Saved. New alerts will appear');
    const org = (await deps.store.getOrg('org-1'))!;
    expect(await deps.store.stalkchainKey(org)).toBe('sc_validkey123');
    expect(org).toMatchObject({ teamId: 'team-2', teamName: 'Trading', labelId: 'label-1', enrich: true, feed: { enabled: true, type: 'buy', minUsd: 500 } });
    expect(org.feed.chain).toBeUndefined();
    expect(org.alertsSince).toBeTruthy();
    expect(calls.labels).toEqual(['team-2']);
    expect(f.calls.filter((c) => c.tool === 'me').map((c) => c.headers.authorization)).toEqual(['Bearer sc_wrongkey999', 'Bearer sc_validkey123']);
  });

  it('rejects a malformed key and a team outside the workspace', async () => {
    const { post, csrf } = await setup();
    expect(await (await post({ csrf, apiKey: 'not-a-key', teamId: 'team-1' })).text()).toContain('does not look like');
    expect(await (await post({ csrf, teamId: 'team-x' })).text()).toContain('Choose the Linear team');
  });

  it('disconnect revokes the token and deletes the workspace', async () => {
    const { deps, post, csrf } = await setup();
    const res = await post({ csrf }, '/settings/disconnect');
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await deps.store.getOrg('org-1')).toBeNull();
  });
});
