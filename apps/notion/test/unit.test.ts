import { afterEach, describe, expect, it, vi } from 'vitest';
import { decrypt, encrypt, safeEqual } from '../src/crypto';
import { addressKind, flagLabels, pickNumber, tokenFacts, walletFacts } from '../src/extract';
import { factBullets, normaliseHandle, reportBlocks } from '../src/reports';
import { StalkChain, StalkChainError } from '../src/stalkchain';
import { fullRefreshDue } from '../src/watchlist';
import { json, makeEnv, makeInstallation, mockFetch, TEST_KEY, toolOk } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('crypto', () => {
  it('round-trips and never stores plaintext', async () => {
    const sealed = await encrypt(TEST_KEY, 'sc_secret_value');
    expect(sealed).toMatch(/^v1\./);
    expect(sealed).not.toContain('sc_secret_value');
    expect(await decrypt(TEST_KEY, sealed)).toBe('sc_secret_value');
  });

  it('fails with another key', async () => {
    const sealed = await encrypt(TEST_KEY, 'x');
    await expect(decrypt(Buffer.alloc(32, 9).toString('base64'), sealed)).rejects.toThrow();
  });

  it('rejects a key that is not 32 bytes', async () => {
    await expect(encrypt(Buffer.alloc(16).toString('base64'), 'x')).rejects.toThrow(/32 bytes/);
  });

  it('compares tokens', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'ab')).toBe(false);
  });
});

describe('extract', () => {
  const brief = {
    verdict: null,
    markdown: '**BONK**: 980k holders, LP burned.',
    sections: {
      onchain: { name: 'Bonk', symbol: 'BONK', priceUsd: 0.00002, marketCapUsd: 1.5e9, holderCount: 980000, top10HoldersPercent: 23.5, riskScore: 1 },
      quality: { organicScore: 87.2, verified: true },
      trackedHolders: { trackedHolders: 14, holders: [{ handle: 'a' }] },
    },
    flags: [{ code: 'mint_authority_live', label: 'Mint authority live' }, 'Top 10 hold 23%'],
  };

  it('reads token facts from a nested brief', () => {
    const f = tokenFacts(brief);
    expect(f).toMatchObject({
      name: 'Bonk',
      symbol: 'BONK',
      priceUsd: 0.00002,
      marketCapUsd: 1.5e9,
      holders: 980000,
      trackedHolders: 14,
      organicScore: 87.2,
      riskScore: 1,
      flags: ['Mint authority live', 'Top 10 hold 23%'],
      brief: '**BONK**: 980k holders, LP burned.',
    });
    expect(f.top10Pct).toBeCloseTo(0.235);
  });

  it('keeps fractional percentages and skips non-numbers', () => {
    expect(tokenFacts({ top10Pct: 0.4 }).top10Pct).toBe(0.4);
    expect(pickNumber({ holders: [1, 2], deep: { holders: '42' } }, ['holders'])).toBe(42);
    expect(tokenFacts({}).priceUsd).toBeNull();
  });

  it('reads wallet totals and top holdings by value', () => {
    const w = walletFacts({ totalUsd: 15234.5, tokens: [
      { symbol: 'SOL', valueUsd: 10000 },
      { symbol: 'BONK', valueUsd: 200 },
      { symbol: 'JUP', valueUsd: 5000 },
    ] });
    expect(w.totalUsd).toBe(15234.5);
    expect(w.topHoldings).toEqual(['SOL $10.0K', 'JUP $5.0K', 'BONK $200.00']);
  });

  it('classifies addresses', () => {
    expect(addressKind('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')).toBe('solana');
    expect(addressKind('0x4200000000000000000000000000000000000006')).toBe('evm');
    expect(addressKind('not an address')).toBeNull();
    expect(addressKind('0x123')).toBeNull();
  });

  it('normalises flags', () => {
    expect(flagLabels(['a', { message: 'b' }, 3, null])).toEqual(['a', 'b']);
  });
});

describe('fullRefreshDue', () => {
  const base = { refreshHours: 6 as const, lastFullRefresh: '2026-12-17T00:00:00.000Z' };
  it('respects the interval with 5 minutes of slack', async () => {
    const inst = await makeInstallation(makeEnv(), base);
    expect(fullRefreshDue(inst, Date.parse('2026-12-17T05:00:00Z'))).toBe(false);
    expect(fullRefreshDue(inst, Date.parse('2026-12-17T05:56:00Z'))).toBe(true);
    expect(fullRefreshDue({ ...inst, refreshHours: 0 }, Date.parse('2027-01-01T00:00:00Z'))).toBe(false);
    expect(fullRefreshDue({ ...inst, lastFullRefresh: null })).toBe(true);
  });
});

describe('StalkChain client', () => {
  it('sends the bearer key, JSON args and X-Max-Credits', async () => {
    const calls = mockFetch({ 'POST /api/v1/tools/stalkchain_token_due_diligence_brief': toolOk({ ok: 1 }) });
    const res = await new StalkChain('sc_k').call('stalkchain_token_due_diligence_brief', { token: 'M' }, 1000);
    expect(res.data).toEqual({ ok: 1 });
    expect(calls[0]).toMatchObject({
      url: 'https://data.stalkchain.com/api/v1/tools/stalkchain_token_due_diligence_brief',
      body: { token: 'M' },
      headers: { authorization: 'Bearer sc_k', 'x-max-credits': '1000', 'content-type': 'application/json' },
    });
  });

  it('parses API errors', async () => {
    mockFetch({
      'POST /api/v1/tools/stalkchain_wallet_portfolio': json(402, {
        error: { code: 'out_of_credits', message: 'Out of credits', next_steps: ['Top up'], retryable: false },
      }),
    });
    const err = await new StalkChain('sc_k').call('stalkchain_wallet_portfolio', { wallet: 'w' }).catch((e) => e);
    expect(err).toBeInstanceOf(StalkChainError);
    expect(err).toMatchObject({ status: 402, code: 'out_of_credits', nextSteps: ['Top up'], retryable: false });
  });

  it('never calls trading tools', () => {
    expect(() => new StalkChain('sc_k').call('stalkchain_agent_buy', {})).toThrow(/Trading tools/);
  });
});

describe('trader report blocks', () => {
  it('strips @ and builds summary, facts and raw data', () => {
    expect(normaliseHandle(' @@cented ')).toBe('cented');
    const data = { handle: 'cented', pnl: { pnlUsd: 12345.678, winRate: 0.61 }, markdown: 'Para one.\n\nPara two.', positions: [{ a: 1 }] };
    expect(factBullets(data)).toEqual(['handle: cented', 'pnl.pnlUsd: 12,345.678', 'pnl.winRate: 0.61']);
    const blocks = reportBlocks('cented', data, '2026-12-17T00:00:00Z');
    const types = blocks.map((b) => (b as { type: string }).type);
    expect(types).toEqual(['paragraph', 'heading_2', 'paragraph', 'paragraph', 'heading_2', 'bulleted_list_item', 'bulleted_list_item', 'bulleted_list_item', 'heading_2', 'code']);
  });

  it('splits long JSON over several 2000-char rich text items', () => {
    const big = { blob: 'x'.repeat(5000) };
    const blocks = reportBlocks('h', big, 'now');
    const codeBlock = blocks.at(-1) as { code: { rich_text: { text: { content: string } }[] } };
    expect(codeBlock.code.rich_text.length).toBe(3);
    expect(codeBlock.code.rich_text.every((t) => t.text.content.length <= 2000)).toBe(true);
  });
});
