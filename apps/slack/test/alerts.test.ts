import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pollAllTeams, pollTeam } from '../src/alerts';
import type { Env } from '../src/env';
import { getSettings, putSettings, sealApiKey } from '../src/settings';
import worker from '../src/index';
import { API_KEY, MINT, TEAM, TestCtx, installTeam, makeEnv, mockFetch, stalkchainJson } from './helpers';

let env: Env;
let alerts: unknown[];
let feed: unknown[];

const fired = (id: string, firedAt: string) => ({
  id, kind: 'price_above', token: MINT, chain: 'solana', symbol: 'BONK', priceUsd: 0.00003, channel: 'webhook',
  status: 'fired', note: null, createdAt: '2026-12-01T00:00:00Z', firedAt, firedDetail: '$BONK: price crossed $0.00003',
});

function stalkchain() {
  return mockFetch([
    (c) => (c.url.endsWith('/stalkchain_alert_list') ? stalkchainJson({ count: alerts.length, active: 0, alerts }, 0) : undefined),
    (c) => (c.url.endsWith('/stalkchain_fomo_alerts') ? stalkchainJson({ alerts: feed, count: feed.length }, 125) : undefined),
  ]);
}

beforeEach(async () => {
  env = makeEnv();
  await installTeam(env);
  await putSettings(env, TEAM, { unfurls: true, feedEnabled: false, alertsChannel: 'C0ALERTS', alertsPrimed: false, ...(await sealApiKey(env, TEAM, API_KEY)) });
  alerts = [fired('a1', '2026-12-17T09:00:00.000Z'), { ...fired('a2', ''), status: 'active', firedAt: null }];
  feed = [];
});
afterEach(() => vi.unstubAllGlobals());

describe('alert polling', () => {
  it('records alerts that fired before the channel was set without posting them', async () => {
    const { byUrl } = stalkchain();
    expect(await pollTeam(env, TEAM)).toEqual({ teamId: TEAM, posted: 0 });
    expect(byUrl('chat.postMessage')).toHaveLength(0);
    expect((await getSettings(env, TEAM)).alertsPrimed).toBe(true);
  });

  it('posts each newly fired alert once', async () => {
    stalkchain();
    await pollTeam(env, TEAM);
    alerts.push(fired('a3', '2026-12-17T10:00:00.000Z'));
    const { byUrl } = stalkchain();
    expect((await pollTeam(env, TEAM)).posted).toBe(1);
    const [msg] = byUrl('chat.postMessage');
    expect(msg.form?.channel).toBe('C0ALERTS');
    expect(msg.form?.text).toBe('StalkChain alert: Price above on $BONK');
    expect(msg.headers.get('authorization')).toBe('Bearer xoxb-test-bot-token');
    expect((await pollTeam(env, TEAM)).posted).toBe(0);
  });

  it('calls only the free alert tool unless the live feed is on', async () => {
    const { byUrl } = stalkchain();
    await pollTeam(env, TEAM);
    expect(byUrl('/api/v1/tools/')).toHaveLength(1);
    expect(byUrl('/api/v1/tools/')[0].headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
  });

  it('live feed starts from now, then posts new events once with the min size filter', async () => {
    await putSettings(env, TEAM, { ...(await getSettings(env, TEAM)), alertsPrimed: true, feedEnabled: true, feedMinUsd: 1000 });
    let { byUrl } = stalkchain();
    await pollTeam(env, TEAM, 1_700_000_000_000);
    expect(byUrl('stalkchain_fomo_alerts')).toHaveLength(0);
    expect((await getSettings(env, TEAM)).feedSince).toBe(1_700_000_000_000);

    feed = [{ alertType: 'buy', eventId: 'e1', trader: 'frankdegods', token: 'PONS', chain: 'robinhood', usdValue: 32520, text: 'frankdegods bought $PONS', ts: 1_700_000_060_000 }];
    ({ byUrl } = stalkchain());
    expect((await pollTeam(env, TEAM)).posted).toBe(1);
    expect(byUrl('stalkchain_fomo_alerts')[0].json).toEqual({ since: 1_700_000_000_000, limit: 50, minUsd: 1000 });
    expect((await getSettings(env, TEAM)).feedSince).toBe(1_700_000_060_000);
    expect((await pollTeam(env, TEAM)).posted).toBe(0);
  });

  it('skips workspaces without a channel or key, and keeps going when one fails', async () => {
    await putSettings(env, 'T0NOCHAN', { unfurls: true, feedEnabled: false });
    await putSettings(env, 'T0BROKEN', { unfurls: true, feedEnabled: false, alertsChannel: 'C1', apiKeyEnc: 'v1:bad:bad' });
    stalkchain();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const results = await pollAllTeams(env);
    expect(results.find((r) => r.teamId === TEAM)?.skipped).toBeUndefined();
    expect(results.find((r) => r.teamId === 'T0NOCHAN')?.skipped).toBe('no alerts channel');
    expect(results.find((r) => r.teamId === 'T0BROKEN')?.skipped).toMatch(/^error/);
  });

  it('runs from the Worker cron trigger', async () => {
    const { byUrl } = stalkchain();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const ctx = new TestCtx();
    await worker.scheduled({} as ScheduledController, env, ctx as unknown as ExecutionContext);
    await ctx.settle();
    expect(byUrl('stalkchain_alert_list')).toHaveLength(1);
  });
});
