import { describe, expect, it } from 'vitest';
import { outputById } from '../frontend/core/outputs';
import { buildPlan, estimate, type Target } from '../frontend/core/plan';
import { runEnrichment, type RecordWriter } from '../frontend/core/runner';
import { StalkChainClient } from '../frontend/core/stalkchain';
import { mint, mockFetch, type Seen } from './helpers';

const target = (id: string, fieldId: string, fieldType: Target['fieldType']): Target => ({ output: outputById(id)!, fieldId, fieldType });

/** A fake StalkChain API that answers the tools the extension uses. */
function api(req: Seen): [number, unknown, Record<string, string>?] {
  const tool = req.url.split('/').pop();
  const body = req.body as Record<string, unknown>;
  const ok = (data: unknown, charged: number) => [200, { data, credits: { charged, remaining: 1_000_000 }, meta: {} }] as [number, unknown];
  switch (tool) {
    case 'stalkchain_token_prices':
      return ok({ tokens: (body.tokens as string[]).map((m, i) => ({ mint: m, priceUsd: 0.001 * (i + 1), change24hPercent: 12.5, liquidityUsd: 5000, priced: true })) }, 250);
    case 'stalkchain_token_onchain':
      return ok({ mint: body.token, symbol: 'TKN', holdersTotal: 1234, risk: { score: 3, rugged: false, flags: [{ name: 'Low liquidity' }] } }, 250);
    case 'stalkchain_wallet_pnl':
      return ok({ wallet: body.wallet, realizedUsd: 1500.25, winRatePercent: 61.5 }, 250);
    default:
      return [404, { error: { code: 'unknown_tool', message: 'Unknown tool' } }];
  }
}

function writer() {
  const writes: { id: string; fields: Record<string, unknown> }[][] = [];
  const w: RecordWriter = {
    updateRecordsAsync: async (records) => {
      writes.push([...records]);
    },
  };
  return { w, writes };
}

const noSleep = async () => {};

async function setup(rowsCount: number, targets: Target[], respond = api) {
  const rows = Array.from({ length: rowsCount }, (_, i) => ({ recordId: `rec${i}`, input: mint(i), existing: {} }));
  const plan = buildPlan(rows, targets, false);
  const { fetch, seen } = mockFetch(respond);
  const client = new StalkChainClient('sc_test', fetch);
  const est = await estimate(plan, async (tool) => ({ credits: tool === 'stalkchain_token_prices' ? 250 : 250, balance: null }));
  return { plan, est, client, seen };
}

describe('runEnrichment', () => {
  it('fetches, converts and writes values in batches of at most 50 records', async () => {
    const targets = [
      target('priceUsd', 'fldPrice', 'number'),
      target('change24h', 'fldChange', 'percent'),
      target('holdersTotal', 'fldHolders', 'number'),
      target('rugged', 'fldRugged', 'checkbox'),
      target('riskFlags', 'fldFlags', 'singleLineText'),
    ];
    const { plan, est, client, seen } = await setup(120, targets);
    const { w, writes } = writer();
    const progress: number[] = [];
    const r = await runEnrichment({
      plan,
      estimate: est,
      callTool: (tool, args, max) => client.call(tool, args, max),
      writer: w,
      maxCredits: est.credits,
      sleep: noSleep,
      minIntervalMs: 0,
      onProgress: (p) => progress.push(p.callsDone),
    });

    expect(r.stopReason).toBe('done');
    expect(r.callsDone).toBe(3 + 120);
    expect(r.creditsSpent).toBe(123 * 250);
    expect(r.recordsUpdated).toBe(120);
    expect(writes.every((batch) => batch.length <= 50)).toBe(true);
    expect(seen.every((s) => s.headers['X-Max-Credits'] === '250')).toBe(true);
    expect(progress.at(-1)).toBe(123);

    const first = writes.flat().find((u) => u.id === 'rec0')!;
    expect(first.fields).toEqual({
      fldPrice: 0.001,
      fldChange: 0.125,
      fldHolders: 1234,
      fldRugged: false,
      fldFlags: 'Low liquidity',
    });
  });

  it('retries rate-limited calls after the advertised delay', async () => {
    let calls = 0;
    const flaky = (req: Seen) => {
      calls++;
      if (calls === 1) return [429, { error: { code: 'rate_limited', message: 'Too many', retryable: true, retry_after_seconds: 2 } }] as [number, unknown];
      return api(req);
    };
    const { plan, est, client } = await setup(1, [target('priceUsd', 'fldPrice', 'number')], flaky);
    const waits: number[] = [];
    const { w, writes } = writer();
    const r = await runEnrichment({
      plan,
      estimate: est,
      callTool: (tool, args, max) => client.call(tool, args, max),
      writer: w,
      maxCredits: 10_000,
      minIntervalMs: 0,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(r.stopReason).toBe('done');
    expect(waits).toContain(2000);
    expect(writes.flat()).toHaveLength(1);
  });

  it('stops the whole run when the key has no credits left', async () => {
    const broke = () => [402, { error: { code: 'insufficient_credits', message: 'Not enough credits', retryable: false } }] as [number, unknown];
    const { plan, est, client, seen } = await setup(10, [target('holdersTotal', 'fldHolders', 'number')], broke);
    const { w, writes } = writer();
    const r = await runEnrichment({
      plan,
      estimate: est,
      callTool: (tool, args, max) => client.call(tool, args, max),
      writer: w,
      maxCredits: 1_000_000,
      sleep: noSleep,
      minIntervalMs: 0,
      concurrency: 1,
    });
    expect(r.stopReason).toBe('fatal');
    expect(r.fatalMessage).toBe('Not enough credits');
    expect(seen).toHaveLength(1);
    expect(writes).toHaveLength(0);
  });

  it('records per-address failures and keeps going', async () => {
    const bad = mint(1);
    const partial = (req: Seen) =>
      (req.body as { token?: string }).token === bad
        ? ([404, { error: { code: 'not_found', message: 'Token not found' } }] as [number, unknown])
        : api(req);
    const { plan, est, client } = await setup(3, [target('holdersTotal', 'fldHolders', 'number')], partial);
    const { w, writes } = writer();
    const r = await runEnrichment({
      plan,
      estimate: est,
      callTool: (tool, args, max) => client.call(tool, args, max),
      writer: w,
      maxCredits: 10_000,
      sleep: noSleep,
      minIntervalMs: 0,
    });
    expect(r.stopReason).toBe('done');
    expect(r.failures).toEqual([{ address: bad, tool: 'stalkchain_token_onchain', message: 'Token not found' }]);
    expect(writes.flat().map((u) => u.id).sort()).toEqual(['rec0', 'rec2']);
  });

  it('never spends past the credit limit', async () => {
    const { plan, est, client, seen } = await setup(10, [target('holdersTotal', 'fldHolders', 'number')]);
    const { w } = writer();
    const r = await runEnrichment({
      plan,
      estimate: est,
      callTool: (tool, args, max) => client.call(tool, args, max),
      writer: w,
      maxCredits: 1000,
      sleep: noSleep,
      minIntervalMs: 0,
    });
    expect(r.stopReason).toBe('budget');
    expect(seen).toHaveLength(4);
    expect(r.creditsSpent).toBe(1000);
    expect(r.recordsUpdated).toBe(4);
  });

  it('stops when cancelled and still saves what was fetched', async () => {
    const { plan, est, client } = await setup(60, [target('holdersTotal', 'fldHolders', 'number')]);
    const ctrl = new AbortController();
    const { w, writes } = writer();
    const r = await runEnrichment({
      plan,
      estimate: est,
      callTool: (tool, args, max) => client.call(tool, args, max),
      writer: w,
      maxCredits: 1_000_000,
      sleep: noSleep,
      minIntervalMs: 0,
      concurrency: 1,
      signal: ctrl.signal,
      onProgress: (p) => {
        if (p.callsDone === 5) ctrl.abort();
      },
    });
    expect(r.stopReason).toBe('cancelled');
    expect(r.callsDone).toBe(5);
    expect(writes.flat()).toHaveLength(5);
  });
});
