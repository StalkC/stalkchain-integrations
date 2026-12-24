import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { loadKey, saveKey } from '../src/keys';
import { StalkChain } from '../src/stalkchain';
import { API_KEY, EVM, GUILD, MINT, USER, apiError, inDm, interaction, kv, makeEnv, manager, mockFetch, run, send, signedRequest, tool, type Call } from './helpers';

const EPHEMERAL = 64;
const USER_KEY = 'sc_users_own_key_9999';
let env: Env;

beforeEach(() => {
  env = makeEnv();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const connectServer = () => saveKey(env, `guild:${GUILD}`, API_KEY);
const bearer = (c: Call) => c.headers.get('authorization');

describe('lookups', () => {
  beforeEach(connectServer);

  const cases: [string, Record<string, string | number>, string, unknown, unknown, string][] = [
    ['token', { address: MINT }, 'stalkchain_token_quality', { token: MINT }, { symbol: 'Bonk', organicScore: 87.4, organicScoreLabel: 'high' }, '87/100 (high)'],
    ['token', { address: EVM }, 'stalkchain_token_info', { chain: 'ethereum', address: EVM }, { symbol: 'USDC' }, '$USDC · ethereum'],
    ['token', { address: EVM, chain: 'base' }, 'stalkchain_token_info', { chain: 'base', address: EVM }, { symbol: 'USDC', chainLabel: 'Base' }, '$USDC · Base'],
    ['wallet', { address: EVM }, 'stalkchain_wallet_portfolio', { wallet: EVM }, { totalValueUsd: 1234567 }, '$1.23M'],
    ['trader', { handle: '@unipcs' }, 'stalkchain_fomo_trader_report', { trader: 'unipcs' }, { identity: { handle: 'unipcs', pnlUsd: 125000 } }, '+$125.0K'],
    ['traders', {}, 'stalkchain_fomo_leaderboard', { window: '7d', limit: 10 }, { traders: [{ rank: 1, handle: 'unipcs', pnlUsd: 976696 }] }, '+$976.7K'],
    ['traders', { window: '24h' }, 'stalkchain_fomo_leaderboard', { window: '24h', limit: 10 }, { traders: [] }, 'no traders'],
    ['smart-money', {}, 'stalkchain_fomo_multi_trader_entries', { windowMinutes: 60, limit: 10 }, { matches: [{ token: 'WIF', distinctTraders: 4 }] }, '$WIF'],
    ['smart-money', { window: 360, chain: 'ethereum' }, 'stalkchain_fomo_multi_trader_entries', { windowMinutes: 360, limit: 10, chain: 'eth' }, { alertsScanned: 50, minTraders: 3, matches: [] }, '3 or more tracked traders'],
  ];
  it.each(cases)('%s %o calls %s and answers in the channel', async (name, options, toolName, body, data, expected) => {
    const { byUrl, answer } = mockFetch(tool(toolName, data));
    const first = await run(env, interaction(name, options));
    expect(first).toEqual({ type: 5, data: {} });
    const [call] = byUrl(toolName);
    expect(call.method).toBe('POST');
    expect(bearer(call)).toBe(`Bearer ${API_KEY}`);
    expect(call.json).toEqual(body);
    const [edit] = byUrl('/messages/@original');
    expect(edit.method).toBe('PATCH');
    expect(edit.url).toBe('https://discord.com/api/v10/webhooks/700000000000000001/interaction-token/messages/@original');
    expect(JSON.stringify(answer())).toContain(expected);
    expect(answer().allowed_mentions).toEqual({ parse: [] });
  });

  it('answers privately with private:True', async () => {
    mockFetch(tool('stalkchain_fomo_leaderboard', {}));
    expect(await run(env, interaction('traders', { private: true }))).toEqual({ type: 5, data: { flags: EPHEMERAL } });
  });

  it.each([
    ['token', { address: 'BONK' }, 'not a token address'],
    ['token', { address: MINT, chain: 'base' }, 'only for 0x addresses'],
    ['wallet', { address: '0x123' }, 'not a wallet address'],
    ['trader', { handle: '<script>' }, 'not a trader handle'],
  ])('explains bad input privately without spending credits: %s %o', async (name, options, message) => {
    const { calls } = mockFetch();
    const first = await run(env, interaction(name, options));
    expect(first.type).toBe(4);
    expect(first.data.flags).toBe(EPHEMERAL);
    expect(first.data.embeds[0].description).toContain(message);
    expect(calls).toHaveLength(0);
  });

  it.each([
    [401, 'rejected this server’s API key'],
    [402, 'out of credits'],
    [404, 'Unknown token'],
    [429, 'too many requests'],
    [503, 'Try again in a minute'],
  ])('turns an upstream %i into a clear message', async (status, message) => {
    const { answer } = mockFetch(apiError(status, 'Unknown token'));
    await run(env, interaction('traders'));
    expect(answer().embeds[0].description).toContain(message);
  });

  it('answers when StalkChain cannot be reached', async () => {
    const { answer } = mockFetch((c) => {
      if (c.url.includes('stalkchain.com')) throw new TypeError('network down');
      return undefined;
    });
    await run(env, interaction('traders'));
    expect(answer().embeds[0].description).toContain('could not answer right now');
  });

  it('retries the answer when Discord has not stored the acknowledgement yet', async () => {
    let refusals = 1;
    const { byUrl } = mockFetch((c) =>
      c.url.includes('/messages/') && refusals-- > 0 ? new Response('{}', { status: 404 }) : tool('stalkchain_fomo_leaderboard', {})(c),
    );
    await run(env, interaction('traders'));
    expect(byUrl('/messages/')).toHaveLength(2);
  });

  it('does not retry a message Discord rejects', async () => {
    const { byUrl } = mockFetch((c) => (c.url.includes('/messages/') ? new Response('{}', { status: 400 }) : tool('stalkchain_fomo_leaderboard', {})(c)));
    await run(env, interaction('traders'));
    expect(byUrl('/messages/')).toHaveLength(1);
  });
});

describe('which key a lookup uses', () => {
  const ok = tool('stalkchain_fomo_leaderboard', {});

  it('asks to connect when there is none', async () => {
    const { calls } = mockFetch();
    const first = await run(env, interaction('traders'));
    expect(first.type).toBe(4);
    expect(first.data.flags).toBe(EPHEMERAL);
    expect(first.data.embeds[0].title).toBe('Connect a StalkChain API key first');
    expect(calls).toHaveLength(0);
  });

  it('prefers the user’s own key over the server’s', async () => {
    await connectServer();
    await saveKey(env, `user:${USER}`, USER_KEY);
    const { byUrl } = mockFetch(ok);
    await run(env, interaction('traders'));
    expect(bearer(byUrl('leaderboard')[0])).toBe(`Bearer ${USER_KEY}`);
  });

  it('uses the user’s key in DMs', async () => {
    await saveKey(env, `user:${USER}`, USER_KEY);
    const { byUrl } = mockFetch(ok);
    await run(env, interaction('traders', {}, inDm));
    expect(byUrl('leaderboard')).toHaveLength(1);
  });

  it('does not use the key of a server that removed the app', async () => {
    await connectServer();
    const { calls } = mockFetch();
    const first = await run(env, interaction('traders', {}, { authorizing_integration_owners: { '1': USER } }));
    expect(first.data.embeds[0].title).toContain('Connect a StalkChain API key');
    expect(calls).toHaveLength(0);
  });

  it('treats a key it can no longer decrypt as not connected', async () => {
    await connectServer();
    env.SETTINGS_ENCRYPTION_KEY = btoa(String.fromCharCode(...new Array(32).fill(2)));
    mockFetch();
    expect((await run(env, interaction('traders'))).data.embeds[0].title).toContain('Connect a StalkChain API key');
  });
});

describe('stored keys', () => {
  it('are encrypted and expire after 90 days', async () => {
    await connectServer();
    expect(kv(env).store.get(`guild:${GUILD}`)).not.toContain(API_KEY);
    expect(kv(env).ttl.get(`guild:${GUILD}`)).toBe(90 * 24 * 60 * 60);
  });

  it('have their expiry pushed back by use, at most weekly', async () => {
    await connectServer();
    const put = vi.spyOn(kv(env), 'put');
    await loadKey(env, `guild:${GUILD}`);
    expect(put).not.toHaveBeenCalled();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 8 * 24 * 60 * 60 * 1000);
    expect((await loadKey(env, `guild:${GUILD}`))?.apiKey).toBe(API_KEY);
    expect(put).toHaveBeenCalledOnce();
  });
});

describe('help, status and disconnect', () => {
  it('help is private and lists every subcommand in manifest.json', async () => {
    const { default: manifest } = await import('../manifest.json');
    const first = await run(env, interaction('help'));
    expect(first.data.flags).toBe(EPHEMERAL);
    for (const o of manifest.commands[0].options.filter((o) => o.name !== 'help')) {
      expect(first.data.embeds[0].description).toContain(`/stalkchain ${o.name}\``);
    }
  });

  const me = (c: Call) => (c.url.endsWith('/api/v1/me') ? Response.json({ data: { credits: 5000 } }) : undefined);

  it('status shows the server key’s balance to managers only', async () => {
    await connectServer();
    const { answer } = mockFetch(me);
    expect((await run(env, interaction('status', {}, manager))).data.flags).toBe(EPHEMERAL);
    expect(answer().embeds[0].description).toContain('**This server’s key:** connected (sc_…abcd), 5,000 credits left');
    await run(env, interaction('status'));
    expect(answer().embeds[0].description).toContain('**This server’s key:** connected\n');
    expect(JSON.stringify(answer())).not.toContain('abcd');
  });

  it('disconnect:server needs Manage Server', async () => {
    await connectServer();
    expect((await run(env, interaction('disconnect', { for: 'server' }))).data.embeds[0].description).toContain('Manage Server');
    expect(await loadKey(env, `guild:${GUILD}`)).toBeDefined();
    await run(env, interaction('disconnect', { for: 'server' }, manager));
    expect(await loadKey(env, `guild:${GUILD}`)).toBeUndefined();
  });

  it('disconnect:me leaves the server key alone', async () => {
    await connectServer();
    await saveKey(env, `user:${USER}`, USER_KEY);
    await run(env, interaction('disconnect', { for: 'me' }));
    expect(await loadKey(env, `user:${USER}`)).toBeUndefined();
    expect(await loadKey(env, `guild:${GUILD}`)).toBeDefined();
  });
});

describe('safety', () => {
  it.each(['stalkchain_agent_buy', 'stalkchain_agent_order_place', 'stalkchain_alert_create'])('cannot call %s', (name) => {
    const { calls } = mockFetch();
    expect(() => new StalkChain(API_KEY).call(name as never, {})).toThrow('not allowed');
    expect(calls).toHaveLength(0);
  });

  it('rejects commands it does not know', async () => {
    const { res } = await send(env, await signedRequest('/interactions', interaction('buy')));
    expect(res.status).toBe(400);
  });
});
