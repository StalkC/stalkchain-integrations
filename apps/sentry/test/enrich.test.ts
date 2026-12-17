import { describe, expect, it } from 'vitest';
import { enrich, tokenFinding, walletFinding, type CallTool } from '../src/enrich';
import { renderNote, renderReportPage } from '../src/render';
import { StalkChainError, type ToolResult } from '../src/stalkchain';
import { FUNDING, MINT, RISKY_LIQUIDITY, RISKY_ONCHAIN, RISKY_QUALITY, WALLET } from './helpers';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const ok = (data: unknown): ToolResult => ({ data: data as Record<string, unknown>, notes: [] });

function fakeCaller(answers: Record<string, unknown | Error>) {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const call: CallTool = async (tool, args) => {
    calls.push([tool, args]);
    const a = answers[tool];
    if (a instanceof Error) throw a;
    if (a === undefined) throw new Error(`unexpected tool ${tool}`);
    return ok(a);
  };
  return { call, calls };
}

describe('tokenFinding', () => {
  it('flags rugged, freeze authority, wash volume and illiquidity', () => {
    const f = tokenFinding({ address: MINT, role: 'token', source: 'tag token.mint' }, {
      onchain: { value: ok(RISKY_ONCHAIN), error: null },
      quality: { value: ok(RISKY_QUALITY), error: null },
      liquidity: { value: ok(RISKY_LIQUIDITY), error: null },
    }, NOW);
    const texts = f.signals.map((s) => `${s.level}:${s.text}`);
    expect(texts.some((t) => t.startsWith('high:Flagged as rugged'))).toBe(true);
    expect(texts.some((t) => t.startsWith('high:Freeze authority is live'))).toBe(true);
    expect(texts.some((t) => t.startsWith('medium:Only 8.4% of 24h volume'))).toBe(true);
    expect(texts.some((t) => t.startsWith('high:Selling even $1K'))).toBe(true);
    expect(f.symbol).toBe('RUG');
    expect(Object.fromEntries(f.facts)).toMatchObject({ Liquidity: '$1.8K', Holders: '412', 'Token age': '24 hours', 'Price impact selling $1K': '23.5%' });
  });

  it('says so when nothing is wrong', () => {
    const f = tokenFinding({ address: MINT, role: 'token', source: 't' }, {
      onchain: { value: ok({ symbol: 'GOOD', liquidityUsd: 2_500_000, freezeAuthorityActive: false, mintAuthorityActive: false, risk: { rugged: false, verified: true } }), error: null },
      quality: { value: ok({ verified: true, organicVolumeShare: { '24h': 71 } }), error: null },
      liquidity: { value: ok({ quoted: true, depth: [{ withinPercent: 5, sellUsd: 400_000, sellBound: 'within' }] }), error: null },
    }, NOW);
    expect(f.signals.map((s) => s.level)).toEqual(['ok', 'ok']);
  });

  it('reads the deployer track record', () => {
    const f = tokenFinding({ address: MINT, role: 'token', source: 't' }, {
      deployer: { value: ok({ deployer: WALLET, tokensLaunched: 24, graduated: 0, dumpedWithin10sPct: 90, deadRatePct: 95 }), error: null },
    }, NOW);
    expect(f.signals.filter((s) => s.level !== 'ok').map((s) => s.level)).toEqual(['high', 'medium']);
    expect(Object.fromEntries(f.facts)['Deployer launches']).toBe('24 (0 graduated)');
  });
});

describe('walletFinding', () => {
  it('flags a fresh wallet funded through a hop', () => {
    const f = walletFinding({ address: WALLET, role: 'wallet', source: 'tag wallet' }, FUNDING.wallets[0]!, null, [], NOW);
    expect(f.signals.map((s) => s.level)).toEqual(['high', 'medium']);
    expect(f.signals[0]!.text).toBe('Fresh wallet: first seen 2 hours ago.');
  });

  it('treats an unreachable first transaction as an old wallet', () => {
    const f = walletFinding({ address: WALLET, role: 'wallet', source: 't' }, { wallet: WALLET, firstSeen: null, reached: false }, null, [], NOW);
    expect(f.signals[0]!.level).toBe('ok');
  });
});

describe('enrich', () => {
  it('runs the three token tools in parallel and one funding call for all wallets', async () => {
    const { call, calls } = fakeCaller({
      stalkchain_token_onchain: RISKY_ONCHAIN,
      stalkchain_token_quality: RISKY_QUALITY,
      stalkchain_token_liquidity: RISKY_LIQUIDITY,
      stalkchain_wallet_funding: FUNDING,
    });
    const r = await enrich([
      { address: MINT, role: 'token', source: 'tag token.mint' },
      { address: WALLET, role: 'wallet', source: 'tag wallet' },
    ], call, { deployer: false, wallets: true }, NOW);
    expect(calls.map((c) => c[0]).sort()).toEqual(['stalkchain_token_liquidity', 'stalkchain_token_onchain', 'stalkchain_token_quality', 'stalkchain_wallet_funding']);
    expect(calls.find((c) => c[0] === 'stalkchain_wallet_funding')![1]).toEqual({ wallets: [WALLET] });
    expect(r.findings.map((f) => f.kind)).toEqual(['token', 'wallet']);
    expect(r.blocking).toBeNull();
  });

  it('classifies an unknown address as a wallet when the router does not know it as a token', async () => {
    const { call, calls } = fakeCaller({ stalkchain_token_quality: { token: WALLET, found: false }, stalkchain_wallet_funding: FUNDING });
    const r = await enrich([{ address: WALLET, role: 'unknown', source: 'message exception' }], call, { deployer: false, wallets: true }, NOW);
    expect(calls.map((c) => c[0])).toEqual(['stalkchain_token_quality', 'stalkchain_wallet_funding']);
    expect(r.findings[0]!.kind).toBe('wallet');
  });

  it('reuses the quality answer for an unknown address that is a token', async () => {
    const { call, calls } = fakeCaller({ stalkchain_token_onchain: RISKY_ONCHAIN, stalkchain_token_quality: RISKY_QUALITY, stalkchain_token_liquidity: RISKY_LIQUIDITY });
    await enrich([{ address: MINT, role: 'unknown', source: 'm' }], call, { deployer: false, wallets: false }, NOW);
    expect(calls.filter((c) => c[0] === 'stalkchain_token_quality')).toHaveLength(1);
  });

  it('surfaces an out-of-credits or bad key error as blocking', async () => {
    const err = new StalkChainError(402, { error: { code: 'insufficient_credits', message: 'Not enough credits', next_steps: ['Top up at https://data.stalkchain.com/dashboard'] } });
    const { call } = fakeCaller({ stalkchain_token_onchain: err, stalkchain_token_quality: err, stalkchain_token_liquidity: err });
    const r = await enrich([{ address: MINT, role: 'token', source: 't' }], call, { deployer: false, wallets: false }, NOW);
    expect(r.blocking).toContain('Not enough credits');
    expect(renderNote(r)).toContain('StalkChain refused the check: Not enough credits');
  });

  it('keeps going when one tool fails for another reason', async () => {
    const { call } = fakeCaller({ stalkchain_token_onchain: RISKY_ONCHAIN, stalkchain_token_quality: RISKY_QUALITY, stalkchain_token_liquidity: new Error('timeout') });
    const r = await enrich([{ address: MINT, role: 'token', source: 't' }], call, { deployer: false, wallets: false }, NOW);
    expect(r.blocking).toBeNull();
    expect(r.findings[0]!.errors).toEqual(['liquidity: timeout']);
    expect(renderNote(r)).toContain('Not checked: liquidity: timeout');
  });
});

describe('rendering', () => {
  it('writes a Markdown note and an escaped HTML page', async () => {
    const { call } = fakeCaller({ stalkchain_token_onchain: { ...RISKY_ONCHAIN, name: '<script>x</script>' }, stalkchain_token_quality: RISKY_QUALITY, stalkchain_token_liquidity: RISKY_LIQUIDITY });
    const r = await enrich([{ address: MINT, role: 'token', source: 'tag token.mint' }], call, { deployer: false, wallets: false }, NOW);
    const note = renderNote(r, { reportUrl: 'https://worker.test/r/abc' });
    expect(note).toMatch(/^\*\*StalkChain on-chain context\*\* \(\d red flags\)/);
    expect(note).toContain(`[Solscan](https://solscan.io/token/${MINT})`);
    expect(note).toContain('[Full StalkChain report](https://worker.test/r/abc)');
    const html = renderReportPage(r, 'https://sentry.io/issues/1/', 'https://worker.test/logo.png');
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
