import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decrypt } from '../src/crypto';
import worker, { handle } from '../src/index';
import { putSecretJson, saveStalkChainKey } from '../src/store';
import { EVM, MINT, ORIGIN, jsonResponse, makeEnv, mockFetch, signedGet, signedPost, toolResult } from './helpers';

let env: ReturnType<typeof makeEnv>;
beforeEach(() => {
  env = makeEnv();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stalkchainRoutes = (c: { url: string }) => {
  if (c.url.endsWith('/stalkchain_token_onchain')) return toolResult({ name: 'Bonk', symbol: 'Bonk', priceUsd: 0.00002, holders: 10 });
  if (c.url.endsWith('/stalkchain_fomo_kol_holders')) return toolResult({ trackedHolderCount: 3, trackedValueUsd: 1200 });
  return undefined;
};

describe('security', () => {
  it('rejects unsigned app component requests with 400 and never calls StalkChain', async () => {
    const calls = mockFetch(() => undefined);
    const res = await handle(new Request(`${ORIGIN}/widget?resource_url=x&expires_at=${encodeURIComponent(new Date(Date.now() + 6e4).toISOString())}`), env);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid or missing request signature.' });
    expect(calls).toHaveLength(0);
  });

  it('rejects expired signed requests', async () => {
    const res = await handle(await signedGet('/widget', { expires_at: '2001-01-01T00:00:00Z' }), env);
    expect(res.status).toBe(400);
  });

  it('answers CORS preflight for app.asana.com', async () => {
    const res = await handle(new Request(`${ORIGIN}/widget`, { method: 'OPTIONS' }), env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.asana.com');
    expect(res.headers.get('access-control-allow-headers')).toContain('X-Asana-Request-Signature');
  });

  it('turns unexpected exceptions into a JSON 500 (Asana retries those)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = { ...env, ENCRYPTION_KEY: 'too-short' };
    await broken.STORE.put('sckey:user:1', 'v1.a.b');
    const res = await worker.fetch(await signedGet('/widget', { resource_url: `${ORIGIN}/r/trader/ansem`, user: '1' }), broken);
    expect(res.status).toBe(500);
  });
});

describe('widget', () => {
  it('asks the user to connect when no StalkChain key is stored', async () => {
    const res = await handle(await signedGet('/widget', { resource_url: `${ORIGIN}/r/token/solana/${MINT}`, user: '1', workspace: '9' }), env);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/Connect StalkChain/);
  });

  it('renders live data with the user key and caches it for 5 minutes', async () => {
    await saveStalkChainKey(env, '1', 'sc_user_one_key');
    const calls = mockFetch(stalkchainRoutes);
    const req = () => signedGet('/widget', { resource_url: `${ORIGIN}/r/token/solana/${MINT}`, user: '1', workspace: '9', task: '5', attachment: '7' });
    const res = await handle(await req(), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { template: string; metadata: { title: string; fields: unknown[] } };
    expect(body.template).toBe('summary_with_details_v0');
    expect(body.metadata.title).toBe('$Bonk');
    expect(body.metadata.fields.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer sc_user_one_key');
    expect(env.STORE.ttls.get(`cache:token:solana:${MINT}`)).toBe(300);

    await handle(await req(), env);
    expect(calls).toHaveLength(2);
  });

  it('falls back to a key shared with the workspace', async () => {
    await saveStalkChainKey(env, 'owner', 'sc_shared_key_123', '9');
    const calls = mockFetch(stalkchainRoutes);
    const res = await handle(await signedGet('/widget', { resource_url: `${ORIGIN}/r/token/solana/${MINT}`, user: 'teammate', workspace: '9' }), env);
    expect(res.status).toBe(200);
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer sc_shared_key_123');
  });

  it('shows StalkChain errors as a readable widget error', async () => {
    await saveStalkChainKey(env, '1', 'sc_user_one_key');
    mockFetch(() => jsonResponse({ error: { code: 'insufficient_credits', message: 'no' } }, 402));
    const res = await handle(await signedGet('/widget', { resource_url: `${ORIGIN}/r/trader/ansem`, user: '1' }), env);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/out of credits/);
  });

  it('stores keys encrypted, never in plain text', async () => {
    await saveStalkChainKey(env, '1', 'sc_secret_value_1');
    const sealed = (await env.STORE.get('sckey:user:1')) ?? '';
    expect(sealed).not.toContain('sc_secret');
    expect(await decrypt(env.ENCRYPTION_KEY, sealed)).toBe('sc_secret_value_1');
  });
});

describe('lookup and modal form', () => {
  it('typeahead offers every EVM chain for a bare 0x address without calling StalkChain', async () => {
    const calls = mockFetch(() => undefined);
    const res = await handle(await signedGet('/lookup/typeahead', { query: EVM, user: '1', workspace: '9' }), env);
    const body = (await res.json()) as { items: { value: string }[] };
    expect(body.items.map((i) => i.value)).toContain(`base:${EVM}`);
    expect(body.items).toHaveLength(6);
    expect(calls).toHaveLength(0);
  });

  it('attaches a resource URL for valid input and errors on junk', async () => {
    await saveStalkChainKey(env, '1', 'sc_user_one_key');
    const ok = await handle(await signedPost('/lookup/attach', { query: '@Ansem', user: '1', workspace: '9', task: '5' }), env);
    expect(await ok.json()).toEqual({ resource_name: '@ansem on StalkChain', resource_url: `${ORIGIN}/r/trader/ansem` });
    const bad = await handle(await signedPost('/lookup/attach', { query: '???', user: '1' }), env);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/Solana mint/);
  });

  it('serves the modal form and returns it with a field error on bad input', async () => {
    const meta = (await (await handle(await signedGet('/form/metadata', { user: '1', workspace: '9', task: '5' }), env)).json()) as {
      template: string;
      metadata: { on_submit_callback: string };
    };
    expect(meta.template).toBe('form_metadata_v0');
    expect(meta.metadata.on_submit_callback).toBe(`${ORIGIN}/form/submit`);

    const bad = await handle(await signedPost('/form/submit', { values: { target: 'nope!' }, user: '1' }), env);
    expect(bad.status).toBe(400);
    const badBody = (await bad.json()) as { metadata: { fields: { id: string; error?: string }[] } };
    expect(badBody.metadata.fields.find((f) => f.id === 'target')?.error).toBeTruthy();

    await saveStalkChainKey(env, '1', 'sc_user_one_key');
    const good = await handle(await signedPost('/form/submit', { values: { target: { title: 't', value: `base:${EVM}` } }, user: '1', task: '5' }), env);
    expect(await good.json()).toEqual({ resource_name: 'Base token 0x83…2913', resource_url: `${ORIGIN}/r/token/base/${EVM}` });
  });
});

describe('OAuth and key connection', () => {
  it('/auth redirects to Asana OAuth with an unguessable state', async () => {
    const res = await handle(new Request(`${ORIGIN}/auth?workspace=9`), env);
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location') ?? '');
    expect(loc.origin + loc.pathname).toBe('https://app.asana.com/-/oauth_authorize');
    expect(loc.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/oauth/callback`);
    expect(loc.searchParams.get('response_type')).toBe('code');
    const state = loc.searchParams.get('state') ?? '';
    expect(state).toMatch(/^[0-9a-f-]{36}$/);
    expect(await env.STORE.get(`state:${state}`)).toBe(JSON.stringify({ workspace: '9' }));
  });

  it('rejects a callback with an unknown state (422)', async () => {
    const res = await handle(new Request(`${ORIGIN}/oauth/callback?code=c&state=forged`), env);
    expect(res.status).toBe(422);
  });

  it('handles Deny by posting an error to app.asana.com and closing', async () => {
    await env.STORE.put('state:s1', '{}');
    const res = await handle(new Request(`${ORIGIN}/oauth/callback?error=access_denied&state=s1`), env);
    const page = await res.text();
    expect(page).toContain('postMessage("error", "https://app.asana.com")');
    expect(page).toContain('window.close()');
    expect(await env.STORE.get('state:s1')).toBeNull();
  });

  it('exchanges the code, then validates and stores the StalkChain key, then signals success', async () => {
    await env.STORE.put('state:s2', JSON.stringify({ workspace: '9' }));
    const calls = mockFetch((c) => {
      if (c.url === 'https://app.asana.com/-/oauth_token') {
        return jsonResponse({ access_token: 'at', refresh_token: 'rt', expires_in: 3600, data: { gid: '42', name: 'Ann' } });
      }
      if (c.url === 'https://data.stalkchain.com/api/v1/me') {
        return c.headers.get('authorization') === 'Bearer sc_good_key_123' ? jsonResponse({ credits: 100 }) : jsonResponse({ error: { message: 'bad key' } }, 401);
      }
      return undefined;
    });
    const cb = await handle(new Request(`${ORIGIN}/oauth/callback?code=abc&state=s2`), env);
    const page = await cb.text();
    expect(calls[0]?.body).toMatchObject({ grant_type: 'authorization_code', code: 'abc', client_secret: env.ASANA_CLIENT_SECRET });
    expect(page).toContain('Signed in to Asana as Ann');
    expect(page).toContain('name="share"');
    const session = /name="session" value="([^"]+)"/.exec(page)?.[1] ?? '';
    expect((await env.STORE.get('asana:42')) ?? '').not.toContain('"at"');

    const post = (fields: Record<string, string>) =>
      handle(new Request(`${ORIGIN}/connect`, { method: 'POST', body: new URLSearchParams(fields) }), env);

    const malformed = await post({ session, api_key: 'hello' });
    expect(await malformed.text()).toContain('Keys start with sc_');

    const rejected = await post({ session, api_key: 'sc_wrong_key_123' });
    expect(await rejected.text()).toContain('did not accept this key');

    const ok = await post({ session, api_key: 'sc_good_key_123', share: '1' });
    expect(await ok.text()).toContain('postMessage("success", "https://app.asana.com")');
    expect(await env.STORE.get('sckey:user:42')).toBeTruthy();
    expect(await env.STORE.get('sckey:ws:9')).toBeTruthy();
    expect(await env.STORE.get(`setup:${session}`)).toBeNull();

    const replay = await post({ session, api_key: 'sc_good_key_123' });
    expect(replay.status).toBe(400);
  });
});

describe('rule action: Add StalkChain research to task', () => {
  async function connectUser() {
    await saveStalkChainKey(env, '42', 'sc_user_key_42');
    await putSecretJson(env, 'asana:42', { access_token: 'asana_at', refresh_token: 'rt', expires_at: Date.now() + 3_600_000 });
  }

  it('serves the config form and validates on submit', async () => {
    const meta = (await (await handle(await signedGet('/rule/research/metadata', { action_type: 'at1', project: 'p1', workspace: '9', user: '42' }), env)).json()) as {
      metadata: { title: string; fields: { id: string }[] };
    };
    expect(meta.metadata.title).toBe('Add StalkChain research to task');
    expect(meta.metadata.fields.map((f) => f.id)).toEqual(['intro', 'target', 'evm_chain', 'options']);

    await connectUser();
    const bad = await handle(await signedPost('/rule/research/submit', { values: { target: '!!' }, action: 'a1', action_type: 'at1', project: 'p1', user: '42' }), env);
    expect(bad.status).toBe(400);
  });

  it('detects the token in the task, comments research, attaches the widget, and is idempotent', async () => {
    await connectUser();
    const submit = await handle(
      await signedPost('/rule/research/submit', {
        values: { target: '', evm_chain: 'base', options: ['attach_widget'] },
        action: 'a1',
        action_type: 'at1',
        project: 'p1',
        user: '42',
        workspace: '9',
        rule_name: 'Research new coins',
      }),
      env,
    );
    expect(submit.status).toBe(200);

    const calls = mockFetch((c) => {
      if (c.url.startsWith('https://app.asana.com/api/1.0/tasks/t1?')) return jsonResponse({ data: { gid: 't1', name: 'Look at this', notes: `CA ${MINT}` } });
      if (c.url === 'https://app.asana.com/api/1.0/tasks/t1/stories') return jsonResponse({ data: { gid: 's1' } }, 201);
      if (c.url === 'https://app.asana.com/api/1.0/attachments') return jsonResponse({ data: { gid: 'att1' } }, 201);
      return stalkchainRoutes(c);
    });
    const run = () => signedPost('/rule/research/run', { action: 'a1', action_type: 'at1', project: 'p1', target_object: 't1', user: '42', workspace: '9', idempotency_key: 'idem-1' });
    const res = await handle(await run(), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ action_result: 'ok' });

    const story = calls.find((c) => c.url.endsWith('/stories'));
    expect(story?.headers.get('authorization')).toBe('Bearer asana_at');
    expect((story?.body as { data: { text: string } }).data.text).toContain('StalkChain research: $Bonk');
    const attach = calls.find((c) => c.url.endsWith('/attachments'));
    expect(attach?.body).toMatchObject({ parent: 't1', url: `${ORIGIN}/r/token/solana/${MINT}`, resource_subtype: 'external' });
    const sc = calls.filter((c) => c.url.includes('data.stalkchain.com'));
    expect(sc.every((c) => c.headers.get('authorization') === 'Bearer sc_user_key_42')).toBe(true);

    const before = calls.length;
    const again = await handle(await run(), env);
    expect(await again.json()).toEqual({ action_result: 'ok' });
    expect(calls.length).toBe(before);
  });

  it('returns a clear error when the task mentions no token or trader', async () => {
    await connectUser();
    await handle(await signedPost('/rule/research/submit', { values: {}, action: 'a2', action_type: 'at1', project: 'p1', user: '42' }), env);
    mockFetch((c) => (c.url.includes('/tasks/t2?') ? jsonResponse({ data: { gid: 't2', name: 'Write the newsletter', notes: '' } }) : undefined));
    const res = await handle(await signedPost('/rule/research/run', { action: 'a2', target_object: 't2', user: '42', idempotency_key: 'k2' }), env);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/No token address/);
  });

  it('refuses to run an unconfigured rule', async () => {
    const res = await handle(await signedPost('/rule/research/run', { action: 'zzz', target_object: 't', user: '1', idempotency_key: 'k' }), env);
    expect(res.status).toBe(400);
  });
});

describe('rule action: Create tasks from StalkChain alerts', () => {
  it('creates one subtask per new alert and never repeats an alert', async () => {
    await saveStalkChainKey(env, '42', 'sc_user_key_42');
    await putSecretJson(env, 'asana:42', { access_token: 'asana_at', expires_at: Date.now() + 3_600_000 });
    const submit = await handle(
      await signedPost('/rule/alerts/submit', {
        values: { trader: '@ansem', token: '', alert_type: 'buy', min_usd: '$1,000', max_per_run: '3' },
        action: 'al1',
        action_type: 'at2',
        project: 'p1',
        user: '42',
      }),
      env,
    );
    expect(submit.status).toBe(200);

    const alerts = [
      { eventId: 'e1', alertType: 'buy', trader: 'ansem', token: 'BONK', tokenAddress: MINT, usdValue: 5000, text: 'ansem bought BONK' },
      { eventId: 'e2', alertType: 'buy', trader: 'ansem', token: 'WIF', usdValue: 2000 },
    ];
    let n = 0;
    const calls = mockFetch((c) => {
      if (c.url.endsWith('/stalkchain_fomo_alerts')) return toolResult({ alerts });
      if (c.url.startsWith('https://app.asana.com/api/1.0/tasks/t9/subtasks')) {
        n += 1;
        return jsonResponse({ data: { gid: `sub${n}`, permalink_url: `https://app.asana.com/0/0/sub${n}` } }, 201);
      }
      return undefined;
    });
    const res = await handle(await signedPost('/rule/alerts/run', { action: 'al1', target_object: 't9', user: '42', idempotency_key: 'r1' }), env);
    const body = (await res.json()) as { action_result: string; resources_created: { resource_name: string }[] };
    expect(body.action_result).toBe('resources_created');
    expect(body.resources_created.map((r) => r.resource_name)).toEqual(['BUY: @ansem BONK ($5.0K)', 'BUY: @ansem WIF ($2.0K)']);
    expect(calls[0]?.body).toEqual({ limit: 50, type: 'buy', trader: 'ansem', minUsd: 1000 });

    const second = await handle(await signedPost('/rule/alerts/run', { action: 'al1', target_object: 't9', user: '42', idempotency_key: 'r2' }), env);
    expect(await second.json()).toEqual({ action_result: 'ok' });
    expect(n).toBe(2);
  });

  it('validates the minimum USD field', async () => {
    await saveStalkChainKey(env, '42', 'sc_user_key_42');
    const res = await handle(await signedPost('/rule/alerts/submit', { values: { min_usd: 'lots' }, action: 'x', action_type: 'y', project: 'p', user: '42' }), env);
    expect(res.status).toBe(400);
  });
});

describe('public routes', () => {
  it('redirects resource URLs to StalkChain and serves a landing page and health', async () => {
    const r = await handle(new Request(`${ORIGIN}/r/token/solana/${MINT}`), env);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe(`https://stalkchain.com/token/${MINT}`);
    expect((await handle(new Request(`${ORIGIN}/r/token/nope/x`), env)).status).toBe(404);
    expect((await handle(new Request(`${ORIGIN}/`), env)).status).toBe(200);
    expect(await (await handle(new Request(`${ORIGIN}/health`), env)).json()).toEqual({ ok: true });
  });
});
