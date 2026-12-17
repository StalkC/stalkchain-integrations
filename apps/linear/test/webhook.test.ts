import { describe, expect, it } from 'vitest';
import { handle } from '../src/app';
import { textForEvent } from '../src/webhook';
import { fakeLinear, linearWebhookRequest, makeCtx, makeDeps, makeEnv, MINT, mockFetch, seedOrg, sign } from './helpers';

const QUALITY = { data: { symbol: 'DACITY', organicScore: 71.2, organicScoreLabel: 'medium', isVerified: false, audit: { mintAuthorityDisabled: true, topHoldersPercentage: 22.5 } } };
const HOLDERS = { data: { trackedHolderCount: 4, trackedValueUsd: 15320.4, trackedShareOfHoldersPct: 0.8, topHolders: [{ handle: 'frank', valueUsd: 9000 }] } };
const REPORT = { data: { handle: 'frank', pnlUsd: 120000, winRatePct: 61.5, closedPositions: 100 } };

function issueEvent(over: Record<string, unknown> = {}) {
  return {
    action: 'create',
    type: 'Issue',
    actor: { id: 'user-9', type: 'user', name: 'Ana' },
    data: { id: 'issue-42', title: 'Look into this token', description: `Mint ${MINT} and trader:@frank` },
    organizationId: 'org-1',
    createdAt: new Date().toISOString(),
    webhookTimestamp: Date.now(),
    webhookId: 'wh-1',
    ...over,
  };
}

async function setup() {
  const env = makeEnv();
  const { ops, calls } = fakeLinear();
  const f = mockFetch({ stalkchain_token_quality: QUALITY, stalkchain_fomo_kol_holders: HOLDERS, stalkchain_fomo_trader_report: REPORT });
  const deps = makeDeps(env, ops, f.fn);
  await seedOrg(deps);
  return { env, deps, calls, f };
}

describe('Linear webhook signature verification', () => {
  it('accepts a correctly signed, fresh webhook', async () => {
    const { deps } = await setup();
    const { ctx, flush } = makeCtx();
    const res = await handle(linearWebhookRequest(issueEvent()), deps, ctx);
    expect(res.status).toBe(200);
    await flush();
  });

  it('rejects a missing Linear-Signature header with 400', async () => {
    const { deps, calls } = await setup();
    const res = await handle(linearWebhookRequest(issueEvent(), { signature: null }), deps, makeCtx().ctx);
    expect(res.status).toBe(400);
    expect(calls.comments).toHaveLength(0);
  });

  it('rejects a signature made with another secret', async () => {
    const { deps, f } = await setup();
    const payload = issueEvent();
    const res = await handle(linearWebhookRequest(payload, { signature: sign(JSON.stringify(payload), 'wrong-secret') }), deps, makeCtx().ctx);
    expect(res.status).toBe(401);
    expect(f.calls).toHaveLength(0);
  });

  it('rejects a body changed after signing', async () => {
    const { deps } = await setup();
    const payload = issueEvent();
    const sig = sign(JSON.stringify(payload));
    const tampered = JSON.stringify({ ...payload, organizationId: 'org-evil' });
    const res = await handle(linearWebhookRequest(payload, { signature: sig, body: tampered }), deps, makeCtx().ctx);
    expect(res.status).toBe(401);
  });

  it('rejects a replay whose signed webhookTimestamp is over a minute old', async () => {
    const { deps } = await setup();
    const res = await handle(linearWebhookRequest(issueEvent({ webhookTimestamp: Date.now() - 2 * 60 * 1000 })), deps, makeCtx().ctx);
    expect(res.status).toBe(401);
  });

  it('rejects a garbage signature of the wrong length', async () => {
    const { deps } = await setup();
    const res = await handle(linearWebhookRequest(issueEvent(), { signature: 'abc' }), deps, makeCtx().ctx);
    expect(res.status).toBe(401);
  });
});

describe('research on mentions', () => {
  it('comments token and trader research and attaches the token, with the org key and credit caps', async () => {
    const { deps, calls, f } = await setup();
    const { ctx, flush } = makeCtx();
    await handle(linearWebhookRequest(issueEvent()), deps, ctx);
    await flush();

    expect(calls.comments).toHaveLength(2);
    const trader = calls.comments.find((c) => c.body.includes('trader report'))!;
    const token = calls.comments.find((c) => c.body.includes('StalkChain research:'))!;
    expect(token.issueId).toBe('issue-42');
    expect(token.body).toContain('$DACITY');
    expect(token.body).toContain('Organic score: 71.2');
    expect(token.body).toContain('Tracked holder count: 4');
    expect(token.body).toContain('frank: $9.0k');
    expect(trader.body).toContain('Win rate: 61.5%');
    expect(trader.body).toContain('PnL: $120.0k');
    expect(calls.attachments).toEqual([
      expect.objectContaining({ issueId: 'issue-42', url: `https://solscan.io/token/${MINT}`, subtitle: '4 tracked traders hold it' }),
    ]);

    const byTool = Object.fromEntries(f.calls.map((c) => [c.tool, c]));
    expect(byTool.stalkchain_token_quality!.body).toEqual({ token: MINT });
    expect(byTool.stalkchain_token_quality!.headers['x-max-credits']).toBe('250');
    expect(byTool.stalkchain_fomo_kol_holders!.headers['x-max-credits']).toBe('500');
    expect(byTool.stalkchain_fomo_trader_report!.body).toEqual({ trader: 'frank' });
    expect(f.calls.every((c) => c.headers.authorization === 'Bearer sc_orgkey_abc123')).toBe(true);
  });

  it('researches each mention once per issue, even when the issue is edited again', async () => {
    const { deps, calls } = await setup();
    for (let i = 0; i < 2; i++) {
      const { ctx, flush } = makeCtx();
      await handle(linearWebhookRequest(issueEvent({ action: 'update', updatedFrom: { description: 'old' } }), { delivery: `d-${i}` }), deps, ctx);
      await flush();
    }
    expect(calls.comments).toHaveLength(2);
  });

  it('processes a repeated Linear-Delivery once', async () => {
    const { deps, f } = await setup();
    for (let i = 0; i < 2; i++) {
      const { ctx, flush } = makeCtx();
      await handle(linearWebhookRequest(issueEvent({ data: { id: `issue-${i}`, title: MINT } }), { delivery: 'same' }), deps, ctx);
      await flush();
    }
    expect(f.calls.filter((c) => c.tool === 'stalkchain_token_quality')).toHaveLength(1);
  });

  it('ignores events caused by the app itself', async () => {
    const { deps, calls, f } = await setup();
    const { ctx, flush } = makeCtx();
    await handle(linearWebhookRequest(issueEvent({ actor: { id: 'app-user', type: 'application' } })), deps, ctx);
    await flush();
    expect(calls.comments).toHaveLength(0);
    expect(f.calls).toHaveLength(0);
  });

  it('does nothing when the workspace has not added a StalkChain key or switched research off', async () => {
    const env = makeEnv();
    const { ops, calls } = fakeLinear();
    const f = mockFetch();
    const deps = makeDeps(env, ops, f.fn);
    await seedOrg(deps, {}, null);
    const { ctx, flush } = makeCtx();
    await handle(linearWebhookRequest(issueEvent()), deps, ctx);
    await seedOrg(deps, { enrich: false });
    await handle(linearWebhookRequest(issueEvent({ data: { id: 'x', title: MINT } })), deps, ctx);
    await flush();
    expect(calls.comments).toHaveLength(0);
    expect(f.calls).toHaveLength(0);
  });

  it('still comments when a tool fails, explaining what went wrong', async () => {
    const env = makeEnv();
    const { ops, calls } = fakeLinear();
    const f = mockFetch({ stalkchain_token_quality: QUALITY }, (url) =>
      url.endsWith('stalkchain_fomo_kol_holders')
        ? Response.json({ error: { code: 'insufficient_credits', message: 'Not enough credits' } }, { status: 402 })
        : undefined,
    );
    const deps = makeDeps(env, ops, f.fn);
    await seedOrg(deps);
    const { ctx, flush } = makeCtx();
    await handle(linearWebhookRequest(issueEvent({ data: { id: 'i', title: MINT } })), deps, ctx);
    await flush();
    expect(calls.comments[0]!.body).toContain('insufficient_credits');
    expect(calls.comments[0]!.body).toContain('data.stalkchain.com/dashboard');
  });

  it('deletes the workspace when Linear reports the app was revoked', async () => {
    const { deps } = await setup();
    const res = await handle(linearWebhookRequest({ type: 'OAuthApp', action: 'revoked', organizationId: 'org-1', oauthClientId: 'c', webhookTimestamp: Date.now() }), deps, makeCtx().ctx);
    expect(res.status).toBe(200);
    expect(await deps.store.getOrg('org-1')).toBeNull();
  });
});

describe('textForEvent', () => {
  it('reads issue creates, title/description updates and comment creates only', () => {
    expect(textForEvent({ type: 'Issue', action: 'create', data: { id: 'a', title: 't', description: 'd' } })).toEqual({ issueId: 'a', text: 't\nd' });
    expect(textForEvent({ type: 'Issue', action: 'update', data: { id: 'a', title: 't' }, updatedFrom: { priority: 1 } })).toBeNull();
    expect(textForEvent({ type: 'Issue', action: 'update', data: { id: 'a', title: 't' }, updatedFrom: { title: 'old' } })).not.toBeNull();
    expect(textForEvent({ type: 'Comment', action: 'create', data: { issueId: 'b', body: 'hi' } })).toEqual({ issueId: 'b', text: 'hi' });
    expect(textForEvent({ type: 'Comment', action: 'update', data: { issueId: 'b', body: 'hi' } })).toBeNull();
    expect(textForEvent({ type: 'Project', action: 'create', data: { id: 'p' } })).toBeNull();
  });
});
