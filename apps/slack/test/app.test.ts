import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import type { Env } from '../src/env';
import { getApiKey, getSettings, putSettings, sealApiKey } from '../src/settings';
import {
  ADMIN, API_KEY, EVM, FORM, INSTALLER, JSON_TYPE, MEMBER, MINT, RESPONSE_URL, TEAM, TestCtx,
  eventBody, installTeam, interactionBody, makeEnv, mockFetch, signedRequest, slashCommand, stalkchainJson,
} from './helpers';

let env: Env;

beforeEach(async () => {
  env = makeEnv();
  await installTeam(env);
});
afterEach(() => vi.unstubAllGlobals());

async function connectKey(extra: Record<string, unknown> = {}) {
  await putSettings(env, TEAM, { unfurls: true, feedEnabled: false, ...(await sealApiKey(env, TEAM, API_KEY)), ...extra });
}

async function post(body: string, type: string) {
  const ctx = new TestCtx();
  const res = await worker.fetch(await signedRequest(body, type), env, ctx as unknown as ExecutionContext);
  const text = await res.text();
  await ctx.settle();
  return { res, text };
}

const quality = {
  token: MINT, symbol: 'Bonk', verified: true, organicScore: 87.4, organicScoreLabel: 'high', tags: ['verified', 'strict'],
  holders: 980000, marketCapUsd: 1.2e9, liquidityUsd: 3.4e7,
  audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercent: 18.2, devBalancePercent: 0, tokensMintedByDev: 1 },
  organicVolumeShare: { '5m': 60, '1h': 62, '6h': 64, '24h': 66.1 }, traders24h: 12000,
};

describe('/stalkchain', () => {
  it('answers help inline without calling StalkChain', async () => {
    const { calls } = mockFetch();
    const { text } = await post(slashCommand('help'), FORM);
    expect(JSON.parse(text).response_type).toBe('ephemeral');
    expect(calls.filter((c) => c.url.includes('stalkchain.com'))).toHaveLength(0);
  });

  it('rejects a bad address inline', async () => {
    mockFetch();
    const { text } = await post(slashCommand('token not-an-address'), FORM);
    expect(text).toContain('is not a Solana mint');
  });

  it('asks to connect a key when the workspace has none', async () => {
    const { byUrl } = mockFetch();
    await post(slashCommand(`token ${MINT}`), FORM);
    const [reply] = byUrl(RESPONSE_URL);
    expect(reply.json.response_type).toBe('ephemeral');
    expect(JSON.stringify(reply.json)).toContain('has not connected a StalkChain API key');
    expect(byUrl('data.stalkchain.com')).toHaveLength(0);
  });

  it('token <mint> calls stalkchain_token_quality with the workspace key and posts a card', async () => {
    await connectKey();
    const { byUrl } = mockFetch([(c) => (c.url.endsWith('/stalkchain_token_quality') ? stalkchainJson(quality) : undefined)]);
    await post(slashCommand(`token ${MINT}`), FORM);
    const [api] = byUrl('/api/v1/tools/stalkchain_token_quality');
    expect(api.method).toBe('POST');
    expect(api.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    expect(api.json).toEqual({ token: MINT });
    const [reply] = byUrl(RESPONSE_URL);
    expect(reply.json.response_type).toBe('in_channel');
    const card = JSON.stringify(reply.json.blocks);
    expect(card).toContain('$Bonk');
    expect(card).toContain('87/100 (high)');
    expect(card).toContain('Revoked');
    expect(card).toContain(`https://stalkchain.com/token/${MINT}`);
  });

  it('token <0x> <chain> calls stalkchain_token_info', async () => {
    await connectKey();
    const info = { chain: 'base', chainLabel: 'Base', address: EVM, name: 'USD Coin', symbol: 'USDC', priceUsd: 1, marketCapUsd: 4.1e9 };
    const { byUrl } = mockFetch([(c) => (c.url.endsWith('/stalkchain_token_info') ? stalkchainJson(info) : undefined)]);
    await post(slashCommand(`token ${EVM} base`), FORM);
    expect(byUrl('stalkchain_token_info')[0].json).toEqual({ chain: 'base', address: EVM });
    expect(JSON.stringify(byUrl(RESPONSE_URL)[0].json.blocks)).toContain('$USDC (USD Coin) · Base');
  });

  it('trader <handle> calls stalkchain_fomo_trader_report', async () => {
    await connectKey();
    const report = {
      identity: { handle: 'unipcs', displayName: 'Uni', pnlUsd: 125000, volumeUsd: 3e6, trades: 812, followers: 4100, wallets: { solana: [MINT], evm: [EVM] } },
      portfolio: { totalValueUsd: 250000, topHoldings: [{ symbol: 'BONK', valueUsd: 50000, portfolioPct: 20 }] },
      closedPositions: { closedSampled: 100, wins: 61, losses: 39, winRatePct: 61, best: { token: 'WIF', realizedPnlUsd: 40000 }, worst: null },
    };
    const { byUrl } = mockFetch([(c) => (c.url.endsWith('/stalkchain_fomo_trader_report') ? stalkchainJson(report, 1000) : undefined)]);
    await post(slashCommand('trader @unipcs'), FORM);
    expect(byUrl('stalkchain_fomo_trader_report')[0].json).toEqual({ trader: 'unipcs' });
    const card = JSON.stringify(byUrl(RESPONSE_URL)[0].json.blocks);
    expect(card).toContain('@unipcs');
    expect(card).toContain('61% (61W / 39L)');
    expect(card).toContain('+$125.0K');
    expect(card).toContain('1,000 credits');
  });

  it('wallet <address> calls stalkchain_wallet_portfolio', async () => {
    await connectKey();
    const portfolio = {
      wallet: EVM, totalValueUsd: 1234567, holdingCount: 2,
      byChain: [{ chain: 'base', chainLabel: 'Base', valueUsd: 1234000 }],
      holdings: [{ chain: 'base', chainLabel: 'Base', symbol: 'USDC', valueUsd: 1234000, portfolioPct: 99.9 }],
      failedChains: [],
    };
    const { byUrl } = mockFetch([(c) => (c.url.endsWith('/stalkchain_wallet_portfolio') ? stalkchainJson(portfolio) : undefined)]);
    await post(slashCommand(`wallet ${EVM}`), FORM);
    expect(byUrl('stalkchain_wallet_portfolio')[0].json).toEqual({ wallet: EVM });
    const card = JSON.stringify(byUrl(RESPONSE_URL)[0].json.blocks);
    expect(card).toContain('$1.23M');
    expect(card).toContain('*USDC* $1.23M (100%) · Base');
  });

  it('explains an out-of-credits key privately', async () => {
    await connectKey();
    const { byUrl } = mockFetch([
      (c) =>
        c.url.includes('/api/v1/tools/')
          ? new Response(JSON.stringify({ error: { code: 'insufficient_credits', message: 'Out of credits', next_steps: ['Top up'], retryable: false } }), { status: 402 })
          : undefined,
    ]);
    await post(slashCommand(`wallet ${EVM}`), FORM);
    const [reply] = byUrl(RESPONSE_URL);
    expect(reply.json.response_type).toBe('ephemeral');
    expect(JSON.stringify(reply.json)).toContain('out of credits');
  });
});

describe('link unfurls', () => {
  const linkEvent = (url: string) =>
    eventBody({ type: 'link_shared', channel: 'C0CHAN', is_bot_user_member: true, user: MEMBER, message_ts: '1700000000.000200', links: [{ domain: new URL(url).hostname, url }], event_ts: '1' });

  it('unfurls a Solscan token link with a token card', async () => {
    await connectKey();
    const { byUrl } = mockFetch([(c) => (c.url.endsWith('/stalkchain_token_quality') ? stalkchainJson(quality) : undefined)]);
    const url = `https://solscan.io/token/${MINT}`;
    await post(linkEvent(url), JSON_TYPE);
    const [unfurl] = byUrl('/api/chat.unfurl');
    expect(unfurl.form?.channel).toBe('C0CHAN');
    expect(unfurl.form?.ts).toBe('1700000000.000200');
    expect(JSON.stringify(unfurl.form?.unfurls[url].blocks)).toContain('$Bonk');
  });

  it('skips unfurls when the workspace turned them off', async () => {
    await connectKey({ unfurls: false });
    const { byUrl } = mockFetch();
    await post(linkEvent(`https://dexscreener.com/solana/${MINT}`), JSON_TYPE);
    expect(byUrl('data.stalkchain.com')).toHaveLength(0);
    expect(byUrl('chat.unfurl')).toHaveLength(0);
  });

  it('leaves a link alone when StalkChain has no answer for it', async () => {
    await connectKey();
    const { byUrl } = mockFetch([(c) => (c.url.includes('/api/v1/tools/') ? new Response('{"error":{"code":"not_found","message":"no"}}', { status: 404 }) : undefined)]);
    await post(linkEvent(`https://dexscreener.com/solana/${MINT}`), JSON_TYPE);
    expect(byUrl('chat.unfurl')).toHaveLength(0);
  });
});

describe('App Home settings', () => {
  const submission = (user: string, apiKey: string | null, channel = 'C0ALERTS', options = ['unfurls']) =>
    interactionBody({
      type: 'view_submission',
      user: { id: user, team_id: TEAM },
      trigger_id: 't',
      view: {
        id: 'V1', type: 'modal', callback_id: 'stalkchain_settings', team_id: TEAM,
        state: {
          values: {
            api_key: { value: { type: 'plain_text_input', value: apiKey } },
            alerts_channel: { value: { type: 'conversations_select', selected_conversation: channel } },
            options: { value: { type: 'checkboxes', selected_options: options.map((value) => ({ value })) } },
            feed_min_usd: { value: { type: 'number_input', value: null } },
          },
        },
      },
    });

  const meOk = (c: { url: string }) => (c.url.endsWith('/api/v1/me') ? stalkchainJson({ credits: 5000 }) : undefined);

  it('publishes the Home tab with a connect button for the installer', async () => {
    const { byUrl } = mockFetch();
    await post(eventBody({ type: 'app_home_opened', user: INSTALLER, channel: 'D0', tab: 'home', event_ts: '1' }), JSON_TYPE);
    const [publish] = byUrl('/api/views.publish');
    expect(publish.form?.user_id).toBe(INSTALLER);
    expect(JSON.stringify(publish.form?.view)).toContain('Connect API key');
  });

  it('hides the settings button from regular members', async () => {
    const { byUrl } = mockFetch();
    await post(eventBody({ type: 'app_home_opened', user: MEMBER, channel: 'D0', tab: 'home', event_ts: '1' }), JSON_TYPE);
    const view = JSON.stringify(byUrl('/api/views.publish')[0].form?.view);
    expect(view).not.toContain('open_settings');
    expect(view).toContain('Only workspace admins');
  });

  it('checks the key against /api/v1/me, then stores it encrypted with the alerts channel', async () => {
    const { byUrl } = mockFetch([meOk]);
    const { text } = await post(submission(ADMIN, API_KEY), FORM);
    expect(text).toBe('');
    expect(byUrl('/api/v1/me')[0].headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    const raw = (env.TEAM_SETTINGS as unknown as { store: Map<string, string> }).store.get(`team:${TEAM}`)!;
    expect(raw).not.toContain(API_KEY);
    const s = await getSettings(env, TEAM);
    expect(s.alertsChannel).toBe('C0ALERTS');
    expect(s.keyHint).toBe('sc_…abcd');
    expect(s.alertsPrimed).toBe(false);
    expect(await getApiKey(env, TEAM)).toBe(API_KEY);
    expect(byUrl('/api/views.publish')).toHaveLength(1);
  });

  it('shows an inline error for a key StalkChain rejects', async () => {
    mockFetch([(c) => (c.url.endsWith('/api/v1/me') ? new Response('{"error":{"code":"unauthorized","message":"bad key"}}', { status: 401 }) : undefined)]);
    const { text } = await post(submission(ADMIN, 'sc_wrongwrongwrong'), FORM);
    expect(JSON.parse(text)).toEqual({ response_action: 'errors', errors: { api_key: 'StalkChain did not accept this key.' } });
    expect(await getApiKey(env, TEAM)).toBeUndefined();
  });

  it('refuses settings changes from non-admins', async () => {
    const { byUrl } = mockFetch([meOk]);
    const { text } = await post(submission(MEMBER, API_KEY), FORM);
    expect(JSON.parse(text).response_action).toBe('errors');
    expect(byUrl('/api/v1/me')).toHaveLength(0);
    expect(await getApiKey(env, TEAM)).toBeUndefined();
  });

  it('keeps the stored key when the field is left empty', async () => {
    await connectKey({ alertsChannel: 'C0OLD', alertsPrimed: true });
    mockFetch([meOk]);
    await post(submission(INSTALLER, null, 'C0OLD', []), FORM);
    const s = await getSettings(env, TEAM);
    expect(await getApiKey(env, TEAM)).toBe(API_KEY);
    expect(s.unfurls).toBe(false);
    expect(s.alertsPrimed).toBe(true);
  });
});

describe('uninstall', () => {
  it('deletes the installation and the stored key', async () => {
    await connectKey();
    mockFetch();
    await post(eventBody({ type: 'app_uninstalled', event_ts: '1' }), JSON_TYPE);
    expect(await getApiKey(env, TEAM)).toBeUndefined();
    expect((env.SLACK_INSTALLATIONS as unknown as { store: Map<string, string> }).store.size).toBe(0);
  });
});
