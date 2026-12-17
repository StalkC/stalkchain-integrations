import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleFetch, handleScheduled } from '../src/index';
import { unseal, type Installation } from '../src/store';
import { json, listOf, makeEnv, makeInstallation, mockFetch, notionRow, toolOk } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const BASE = 'https://notion.example.com';
const SOL_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const EVM_TOKEN = '0x4200000000000000000000000000000000000006';
const SOL_WALLET = '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1';

const tokenResponse = {
  access_token: 'ntn_new_access',
  token_type: 'bearer',
  refresh_token: 'ntn_new_refresh',
  bot_id: 'bot-9',
  workspace_id: 'ws-9',
  workspace_name: 'Trading desk',
  workspace_icon: null,
  owner: { type: 'workspace', workspace: true },
  duplicated_template_id: null,
};

const searchPages = listOf([
  { object: 'page', id: '22222222-2222-2222-2222-222222222222', parent: { type: 'workspace' }, properties: { title: { type: 'title', title: [{ plain_text: 'Research' }] } } },
]);

async function getInst(env: ReturnType<typeof makeEnv>, id = 'ws-1'): Promise<Installation> {
  return JSON.parse(env.INSTALLS.map.get(`ws:${id}`)!);
}

async function sessionCookie(env: ReturnType<typeof makeEnv>, workspaceId = 'ws-1') {
  await env.INSTALLS.put('session:sid1', JSON.stringify({ workspaceId, csrf: 'csrf-token' }));
  return '__Host-sc_session=sid1';
}

function post(path: string, cookie: string, fields: Record<string, string>) {
  return new Request(BASE + path, { method: 'POST', headers: { Cookie: cookie }, body: new URLSearchParams(fields) });
}

describe('OAuth', () => {
  it('starts at Notion with owner=user, our redirect URI and a stored state', async () => {
    const env = makeEnv();
    const res = await handleFetch(new Request(`${BASE}/oauth/start`), env);
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('Location')!);
    expect(loc.origin + loc.pathname).toBe('https://api.notion.com/v1/oauth/authorize');
    expect(loc.searchParams.get('client_id')).toBe('client-id');
    expect(loc.searchParams.get('response_type')).toBe('code');
    expect(loc.searchParams.get('owner')).toBe('user');
    expect(loc.searchParams.get('redirect_uri')).toBe(`${BASE}/oauth/callback`);
    expect(env.INSTALLS.map.has(`state:${loc.searchParams.get('state')}`)).toBe(true);
  });

  it('rejects an unknown state', async () => {
    const res = await handleFetch(new Request(`${BASE}/oauth/callback?code=c&state=forged`), makeEnv());
    expect(res.status).toBe(400);
  });

  it('reports a denied consent', async () => {
    const res = await handleFetch(new Request(`${BASE}/oauth/callback?error=access_denied`), makeEnv());
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('not granted');
  });

  it('exchanges the code with Basic auth, stores tokens encrypted and opens a session', async () => {
    const env = makeEnv();
    await env.INSTALLS.put('state:s1', '1');
    const calls = mockFetch({ 'POST /v1/oauth/token': tokenResponse });
    const res = await handleFetch(new Request(`${BASE}/oauth/callback?code=abc&state=s1`), env);

    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/settings');
    expect(res.headers.get('Set-Cookie')).toMatch(/^__Host-sc_session=[\w-]+; Path=\/; HttpOnly; Secure; SameSite=Lax/);
    expect(calls[0]!.headers.authorization).toBe(`Basic ${btoa('client-id:client-secret')}`);
    expect(calls[0]!.body).toMatchObject({ grant_type: 'authorization_code', code: 'abc', redirect_uri: `${BASE}/oauth/callback` });
    expect(env.INSTALLS.map.has('state:s1')).toBe(false);

    const raw = env.INSTALLS.map.get('ws:ws-9')!;
    expect(raw).not.toContain('ntn_new_access');
    const inst = await getInst(env, 'ws-9');
    expect(await unseal(env, inst.notionTokenEnc)).toBe('ntn_new_access');
    expect(await unseal(env, inst.notionRefreshEnc!)).toBe('ntn_new_refresh');
    expect(inst).toMatchObject({ workspaceName: 'Trading desk', stalkchainKeyEnc: null, refreshHours: 24 });
  });

  it('accepts Marketplace installs without state and builds databases in the duplicated template', async () => {
    const env = makeEnv();
    let created = 0;
    const calls = mockFetch({
      'POST /v1/oauth/token': { ...tokenResponse, duplicated_template_id: 'tpl-page' },
      'POST /v1/databases': () => ({ object: 'database', id: `db-${++created}`, data_sources: [{ id: `ds-${created}`, name: 'x' }] }),
      'POST /v1/pages': { object: 'page', id: 'example-row', url: 'https://www.notion.so/x' },
    });
    const res = await handleFetch(new Request(`${BASE}/oauth/callback?code=abc`), env);
    expect(res.status).toBe(302);
    const dbCalls = calls.filter((c) => c.url.endsWith('/v1/databases'));
    expect(dbCalls.map((c) => (c.body as { title: { text: { content: string } }[] }).title[0]!.text.content)).toEqual([
      'StalkChain watchlist',
      'StalkChain trader reports',
    ]);
    expect(dbCalls[0]!.body).toMatchObject({ parent: { type: 'page_id', page_id: 'tpl-page' }, initial_data_source: { properties: { Address: { rich_text: {} } } } });
    expect(dbCalls[0]!.headers['notion-version']).toBe('2025-09-03');
    expect(calls.find((c) => c.url.endsWith('/v1/pages'))!.body).toMatchObject({ parent: { type: 'data_source_id', data_source_id: 'ds-1' } });
    expect(await getInst(env, 'ws-9')).toMatchObject({ parentPageId: 'tpl-page', watchlistDataSourceId: 'ds-1', reportsDataSourceId: 'ds-2' });
  });

  it('keeps the saved StalkChain key when a workspace reconnects', async () => {
    const env = makeEnv();
    const before = await makeInstallation(env, { workspaceId: 'ws-9' });
    mockFetch({ 'POST /v1/oauth/token': tokenResponse });
    await handleFetch(new Request(`${BASE}/oauth/callback?code=abc`), env);
    const after = await getInst(env, 'ws-9');
    expect(after.stalkchainKeyEnc).toBe(before.stalkchainKeyEnc);
    expect(after.watchlistDataSourceId).toBe('ds-w');
  });
});

describe('settings', () => {
  it('sends visitors without a session through Notion sign-in', async () => {
    const res = await handleFetch(new Request(`${BASE}/settings`), makeEnv());
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/oauth/start');
  });

  it('renders shared pages and the key state', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    mockFetch({ 'POST /v1/search': searchPages });
    const res = await handleFetch(new Request(`${BASE}/settings`, { headers: { Cookie: await sessionCookie(env) } }), env);
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).toContain('Research');
    expect(body).toContain('ends in 1234');
    expect(body).not.toContain('sc_testkey1234');
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('rejects a form with a wrong CSRF token', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    const res = await handleFetch(post('/settings/key', await sessionCookie(env), { csrf: 'nope', key: 'sc_abcdefghijkl' }), env);
    expect(res.status).toBe(403);
  });

  it('checks a new key against /api/v1/me (free) and stores it encrypted', async () => {
    const env = makeEnv();
    await makeInstallation(env, { stalkchainKeyEnc: null, stalkchainKeyHint: null });
    const calls = mockFetch({ 'GET /api/v1/me': { email: 'a@b.co', balance: 5000 }, 'POST /v1/search': searchPages });
    const res = await handleFetch(post('/settings/key', await sessionCookie(env), { csrf: 'csrf-token', key: 'sc_live_abcdefgh9876' }), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Key checked and saved');
    expect(calls[0]).toMatchObject({ url: 'https://data.stalkchain.com/api/v1/me', headers: { authorization: 'Bearer sc_live_abcdefgh9876' } });
    const inst = await getInst(env);
    expect(inst.stalkchainKeyHint).toBe('9876');
    expect(await unseal(env, inst.stalkchainKeyEnc!)).toBe('sc_live_abcdefgh9876');
    expect(env.INSTALLS.map.get('ws:ws-1')).not.toContain('sc_live_abcdefgh9876');
  });

  it('does not save a key StalkChain rejects', async () => {
    const env = makeEnv();
    await makeInstallation(env, { stalkchainKeyEnc: null, stalkchainKeyHint: null });
    mockFetch({
      'GET /api/v1/me': json(401, { error: { code: 'unauthorized', message: 'Invalid API key', next_steps: ['Create a key in the dashboard'] } }),
      'POST /v1/search': searchPages,
    });
    const res = await handleFetch(post('/settings/key', await sessionCookie(env), { csrf: 'csrf-token', key: 'sc_wrongwrongwrong' }), env);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Invalid API key');
    expect((await getInst(env)).stalkchainKeyEnc).toBeNull();
  });

  it('saves the refresh schedule', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    mockFetch({ 'POST /v1/search': searchPages });
    await handleFetch(post('/settings/schedule', await sessionCookie(env), { csrf: 'csrf-token', hours: '6' }), env);
    expect((await getInst(env)).refreshHours).toBe(6);
  });

  it('writes a trader report page from the form', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    const calls = mockFetch({
      'POST /v1/pages': { object: 'page', id: 'rep-1', url: 'https://www.notion.so/rep1' },
      'POST /api/v1/tools/stalkchain_fomo_trader_report': toolOk({ handle: 'cented', pnlUsd: 5000, winRate: 62 }),
      'PATCH /v1/blocks/*/children': listOf([]),
      'PATCH /v1/pages/*': { object: 'page', id: 'rep-1' },
      'POST /v1/search': searchPages,
    });
    const res = await handleFetch(post('/settings/report', await sessionCookie(env), { csrf: 'csrf-token', handle: '@cented' }), env);
    expect(await res.text()).toContain('Report written: https://www.notion.so/rep1');
    expect(calls.find((c) => c.url.includes('fomo_trader_report'))).toMatchObject({ body: { trader: 'cented' }, headers: { 'x-max-credits': '1000' } });
    const update = calls.find((c) => c.method === 'PATCH' && c.url.endsWith('/v1/pages/rep-1'))!;
    expect(update.body).toMatchObject({ properties: { 'PnL (USD)': { number: 5000 }, 'Win rate': { number: 0.62 }, Generate: { checkbox: false } } });
  });

  it('disconnect revokes the Notion token and deletes everything stored', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    const calls = mockFetch({ 'POST /v1/oauth/revoke': {} });
    const res = await handleFetch(post('/settings/disconnect', await sessionCookie(env), { csrf: 'csrf-token' }), env);
    expect(res.status).toBe(200);
    expect(calls[0]!.body).toEqual({ token: 'ntn_access' });
    expect(env.INSTALLS.map.has('ws:ws-1')).toBe(false);
  });
});

describe('watchlist refresh', () => {
  function routes(extra: Record<string, unknown> = {}) {
    return {
      'POST /v1/data_sources/ds-w/query': listOf([
        notionRow('r-sol', { name: 'BONK', address: SOL_MINT, type: 'Token' }),
        notionRow('r-evm', { address: EVM_TOKEN, chain: 'ethereum' }),
        notionRow('r-wallet', { name: 'Whale', address: SOL_WALLET, type: 'Wallet' }),
        notionRow('r-empty', {}),
        notionRow('r-bad', { name: 'typo', address: 'hello' }),
      ]),
      'POST /api/v1/tools/stalkchain_token_due_diligence_brief': (c: { body: { token: string } }) =>
        toolOk({ symbol: c.body.token === EVM_TOKEN ? 'WETH' : 'BONK', priceUsd: 1.5, holderCount: 1200, trackedHolders: 3, flags: ['LP not burned'], markdown: 'Brief.' }),
      'POST /api/v1/tools/stalkchain_wallet_portfolio': toolOk({ totalUsd: 2500, tokens: [{ symbol: 'SOL', valueUsd: 2500 }] }, 250),
      'PATCH /v1/pages/*': { object: 'page' },
      ...extra,
    };
  }

  it('fills token and wallet rows from the right tools and unticks Refresh', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    const calls = mockFetch(routes({ 'POST /v1/search': searchPages }));
    const res = await handleFetch(post('/settings/refresh', await sessionCookie(env), { csrf: 'csrf-token' }), env);
    expect(res.status).toBe(200);

    const tool = calls.filter((c) => c.url.includes('/api/v1/tools/'));
    expect(tool.map((c) => [c.url.split('/').pop(), c.body, c.headers['x-max-credits']])).toEqual([
      ['stalkchain_token_due_diligence_brief', { token: SOL_MINT }, '1000'],
      ['stalkchain_token_due_diligence_brief', { token: EVM_TOKEN, chain: 'ethereum' }, '1000'],
      ['stalkchain_wallet_portfolio', { wallet: SOL_WALLET, minValueUsd: 1 }, '250'],
    ]);
    const updates = Object.fromEntries(calls.filter((c) => c.method === 'PATCH').map((c) => [c.url.split('/').pop(), (c.body as { properties: Record<string, unknown> }).properties]));
    expect(updates['r-sol']).toMatchObject({ 'Price (USD)': { number: 1.5 }, Holders: { number: 1200 }, 'Tracked trader holders': { number: 3 }, Refresh: { checkbox: false } });
    expect(updates['r-sol']).not.toHaveProperty('Name'); // user's own name is kept
    expect(updates['r-evm']).toMatchObject({ Name: { title: [{ text: { content: 'WETH' } }] } });
    expect(updates['r-wallet']).toMatchObject({ 'Portfolio value (USD)': { number: 2500 }, 'Top holdings': { rich_text: [{ text: { content: 'SOL $2.5K' } }] } });
    expect(updates['r-bad']).toMatchObject({ Status: { rich_text: [{ text: { content: 'Address is not a Solana mint or 0x address' } }] } });
    expect(updates).not.toHaveProperty('r-empty');
  });

  it('shows a summary on the settings page', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    mockFetch(routes({ 'POST /v1/search': searchPages }));
    const res = await handleFetch(post('/settings/refresh', await sessionCookie(env), { csrf: 'csrf-token' }), env);
    expect(await res.text()).toContain('Refreshed 4 rows, 0 failed, 1 without an address.');
    expect((await getInst(env)).lastFullRefresh).not.toBeNull();
  });

  it('stops spending once StalkChain says the account is out of credits', async () => {
    const env = makeEnv();
    await makeInstallation(env);
    const calls = mockFetch(
      routes({
        'POST /api/v1/tools/stalkchain_token_due_diligence_brief': json(402, { error: { code: 'out_of_credits', message: 'Out of credits', next_steps: [] } }),
        'POST /v1/search': searchPages,
      }),
    );
    const res = await handleFetch(post('/settings/refresh', await sessionCookie(env), { csrf: 'csrf-token' }), env);
    expect(await res.text()).toContain('Stopped: out_of_credits: Out of credits');
    expect(calls.filter((c) => c.url.includes('/api/v1/tools/'))).toHaveLength(1);
  });
});

describe('cron', () => {
  it('handles ticked rows and Generate requests, refreshes Notion tokens on 401, and isolates workspaces', async () => {
    const env = makeEnv();
    await makeInstallation(env, { refreshHours: 0 });
    await makeInstallation(env, { workspaceId: 'ws-broken', watchlistDataSourceId: 'ds-broken', reportsDataSourceId: 'ds-broken-r', refreshHours: 0 });
    await makeInstallation(env, { workspaceId: 'ws-nokey', stalkchainKeyEnc: null });

    let reportQueries = 0;
    const calls = mockFetch({
      'POST /v1/data_sources/ds-r/query': (c: { headers: Record<string, string> }) => {
        // First Notion call with the old token fails: the worker must refresh and retry.
        if (c.headers.authorization === 'Bearer ntn_access' && reportQueries++ === 0) return json(401, { object: 'error', status: 401, code: 'unauthorized', message: 'expired' });
        return listOf([{ object: 'page', id: 'req-1', properties: { Handle: { type: 'title', title: [{ plain_text: '@ansem' }] } } }]);
      },
      'POST /v1/oauth/token': { ...tokenResponse, access_token: 'ntn_refreshed', workspace_id: 'ws-1' },
      'POST /v1/data_sources/ds-w/query': (c: { body: { filter?: unknown } }) => {
        expect(c.body.filter).toEqual({ property: 'Refresh', checkbox: { equals: true } });
        return listOf([notionRow('r-1', { address: SOL_MINT })]);
      },
      'POST /v1/data_sources/ds-broken-r/query': json(404, { object: 'error', status: 404, code: 'object_not_found', message: 'gone' }),
      'POST /api/v1/tools/stalkchain_fomo_trader_report': toolOk({ pnlUsd: 1 }),
      'POST /api/v1/tools/stalkchain_token_due_diligence_brief': toolOk({ priceUsd: 2 }),
      'PATCH /v1/blocks/*/children': listOf([]),
      'PATCH /v1/pages/*': { object: 'page' },
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await handleScheduled(env, Date.parse('2026-12-17T12:00:00Z'));

    const refresh = calls.find((c) => c.url.endsWith('/v1/oauth/token'))!;
    expect(refresh.body).toEqual({ grant_type: 'refresh_token', refresh_token: 'ntn_refresh' });
    expect(await unseal(env, (await getInst(env)).notionTokenEnc)).toBe('ntn_refreshed');
    expect(calls.find((c) => c.url.includes('fomo_trader_report'))!.body).toEqual({ trader: 'ansem' });
    expect(calls.filter((c) => c.url.includes('due_diligence'))).toHaveLength(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('workspace ws-broken'));
    expect(calls.some((c) => c.url.includes('ds-nokey'))).toBe(false);
  });

  it('runs the full refresh when the interval is due', async () => {
    const env = makeEnv();
    await makeInstallation(env, { refreshHours: 1, lastFullRefresh: '2026-12-17T10:00:00.000Z' });
    mockFetch({
      'POST /v1/data_sources/ds-r/query': listOf([]),
      'POST /v1/data_sources/ds-w/query': (c: { body: { filter?: unknown } }) => {
        expect(c.body.filter).toBeUndefined();
        return listOf([]);
      },
    });
    await handleScheduled(env, Date.parse('2026-12-17T12:00:00Z'));
    expect((await getInst(env)).lastFullRefresh).not.toBe('2026-12-17T10:00:00.000Z');
  });
});
