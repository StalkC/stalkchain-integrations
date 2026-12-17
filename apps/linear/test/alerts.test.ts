import { describe, expect, it } from 'vitest';
import { itemsFromAlertList, itemsFromFeed, itemsFromWebhook, newestTs } from '../src/alerts';
import { handle } from '../src/app';
import { pollOrg } from '../src/sync';
import { ALERT_LIST, fakeLinear, makeCtx, makeDeps, makeEnv, MINT, mockFetch, seedOrg } from './helpers';

const FEED = {
  data: {
    alerts: [
      { alertType: 'buy', source: 'feed', eventId: 'ev-1', trader: 'frank', token: 'WIF', tokenAddress: MINT, chain: 'solana', usdValue: 25000, text: 'frank bought WIF', ts: 1765950000000 },
      { alertType: 'sell', source: 'feed', eventId: 'ev-2', trader: 'ana', token: 'BONK', chain: 'solana', usdValue: -1200, ts: '2026-12-17T10:00:00.000Z' },
    ],
  },
};

describe('alert normalisation', () => {
  it('turns only fired user alerts into issues, after the connect time', () => {
    const items = itemsFromAlertList(ALERT_LIST, '2026-11-01T00:00:00Z');
    expect(items).toHaveLength(1);
    expect(items[0]!.title).toBe('StalkChain: Smart money buy on $DACITY');
    expect(items[0]!.description).toContain('3 tracked traders bought $DACITY');
    expect(items[0]!.description).toContain(`https://solscan.io/token/${MINT}`);
    expect(items[0]!.dedupeKey).toBe('alert:6a440c61-0d19-45c7-92f3-52d51a5117b1:2026-11-10T23:55:08.052Z');
    expect(itemsFromAlertList(ALERT_LIST, '2026-12-01T00:00:00Z')).toHaveLength(0);
  });

  it('turns feed items into issues keyed by eventId', () => {
    const items = itemsFromFeed(FEED);
    expect(items.map((i) => i.dedupeKey)).toEqual(['feed:ev-1', 'feed:ev-2']);
    expect(items[0]!.title).toBe('StalkChain: @frank buy $WIF ($25.0k)');
    expect(items[1]!.title).toContain('(-$1.2k)');
    expect(newestTs(FEED)).toBe('2026-12-17T10:00:00.000Z');
  });

  it('accepts forwarded payloads of either shape and drops unusable ones', () => {
    expect(itemsFromWebhook(ALERT_LIST.data.alerts[0])).toHaveLength(1);
    expect(itemsFromWebhook([FEED.data.alerts[0], { hello: 'world' }])).toHaveLength(1);
    expect(itemsFromWebhook('nope')).toHaveLength(0);
  });

  it('keeps third-party text from injecting Markdown links', () => {
    const [item] = itemsFromFeed({ data: [{ eventId: 'x', trader: 'evil', text: 'click [here](https://phish.example)' }] });
    expect(item!.description).not.toContain('](https://phish');
  });
});

describe('cron poll', () => {
  it('creates one labelled issue per fired alert and never twice', async () => {
    const env = makeEnv();
    const { ops, calls } = fakeLinear();
    const f = mockFetch({ stalkchain_alert_list: ALERT_LIST });
    const deps = makeDeps(env, ops, f.fn);
    const org = await seedOrg(deps);
    expect(await pollOrg(deps, org)).toBe(1);
    expect(await pollOrg(deps, (await deps.store.getOrg('org-1'))!)).toBe(0);
    expect(calls.issues).toEqual([expect.objectContaining({ teamId: 'team-1', labelIds: ['label-1'], title: 'StalkChain: Smart money buy on $DACITY' })]);
    expect(calls.labels).toEqual(['team-1']);
    expect(f.calls.every((c) => c.tool === 'stalkchain_alert_list')).toBe(true);
  });

  it('starts the live feed from now, then polls newer items with a credit cap and filters', async () => {
    const env = makeEnv();
    const { ops, calls } = fakeLinear();
    const f = mockFetch({ stalkchain_alert_list: { data: { alerts: [] } }, stalkchain_fomo_alerts: FEED });
    const deps = makeDeps(env, ops, f.fn);
    await seedOrg(deps, { feed: { enabled: true, type: 'buy', minUsd: 1000 } });

    await pollOrg(deps, (await deps.store.getOrg('org-1'))!);
    expect(f.calls.some((c) => c.tool === 'stalkchain_fomo_alerts')).toBe(false);
    const cursor = (await deps.store.getOrg('org-1'))!.feedCursor!;
    expect(cursor).toBeTruthy();

    await pollOrg(deps, (await deps.store.getOrg('org-1'))!);
    const feedCall = f.calls.find((c) => c.tool === 'stalkchain_fomo_alerts')!;
    expect(feedCall.body).toEqual({ since: cursor, limit: 50, type: 'buy', minUsd: 1000 });
    expect(feedCall.headers['x-max-credits']).toBe('125');
    expect(calls.issues).toHaveLength(2);
    expect((await deps.store.getOrg('org-1'))!.feedCursor).toBe(cursor > '2026-12-17T10:00:00.000Z' ? cursor : '2026-12-17T10:00:00.000Z');
  });

  it('skips workspaces without a team or key', async () => {
    const env = makeEnv();
    const { ops, calls } = fakeLinear();
    const f = mockFetch({ stalkchain_alert_list: ALERT_LIST });
    const deps = makeDeps(env, ops, f.fn);
    expect(await pollOrg(deps, await seedOrg(deps, { teamId: undefined }))).toBe(0);
    expect(await pollOrg(deps, await seedOrg(deps, {}, null))).toBe(0);
    expect(calls.issues).toHaveLength(0);
    expect(f.calls).toHaveLength(0);
  });
});

describe('POST /alerts/<orgId>', () => {
  const req = (body: unknown, token?: string) =>
    new Request('https://linear.example.workers.dev/alerts/org-1-abcdef', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });

  it('requires the workspace ingest token and creates deduped issues', async () => {
    const env = makeEnv();
    const { ops, calls } = fakeLinear();
    const deps = makeDeps(env, ops, mockFetch().fn);
    await seedOrg(deps, { orgId: 'org-1-abcdef' });
    const { ctx } = makeCtx();
    expect((await handle(req(FEED), deps, ctx)).status).toBe(401);
    expect((await handle(req(FEED, 'wrong-token-xxxxx'), deps, ctx)).status).toBe(401);
    const ok = await handle(req(FEED, 'ingest-token-xyz'), deps, ctx);
    expect(await ok.json()).toEqual({ received: 2, created: 2 });
    const again = await handle(req(FEED, 'ingest-token-xyz'), deps, ctx);
    expect(await again.json()).toEqual({ received: 2, created: 0 });
    expect(calls.issues).toHaveLength(2);
    expect((await handle(req({ nothing: true }, 'ingest-token-xyz'), deps, ctx)).status).toBe(422);
  });
});
