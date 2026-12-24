import { describe, expect, it } from 'vitest';
import { md } from '../src/format';
import { evmTokenMessage, helpMessage, leaderboardMessage, smartMoneyMessage, solanaTokenMessage, traderMessage, walletMessage, type Message } from '../src/messages';
import { EVM, MINT } from './helpers';

/** https://docs.discord.com/developers/resources/message#embed-object-embed-limits */
function expectWithinLimits(m: Message) {
  let total = 0;
  for (const e of m.embeds) {
    expect(e.title?.length ?? 0).toBeLessThanOrEqual(256);
    expect(e.description?.length ?? 0).toBeLessThanOrEqual(4096);
    expect(e.fields?.length ?? 0).toBeLessThanOrEqual(25);
    for (const f of e.fields ?? []) {
      expect(f.name.length).toBeGreaterThan(0);
      expect(f.name.length).toBeLessThanOrEqual(256);
      expect(f.value.length).toBeGreaterThan(0);
      expect(f.value.length).toBeLessThanOrEqual(1024);
      total += f.name.length + f.value.length;
    }
    expect(e.footer?.text.length ?? 0).toBeLessThanOrEqual(2048);
    total += (e.title?.length ?? 0) + (e.description?.length ?? 0) + (e.footer?.text.length ?? 0);
  }
  expect(total).toBeLessThanOrEqual(6000);
  for (const row of m.components ?? []) {
    expect(row.components.length).toBeLessThanOrEqual(5);
    for (const b of row.components) {
      expect(b.label.length).toBeLessThanOrEqual(80);
      expect(b.url.length).toBeLessThanOrEqual(512);
    }
  }
}

const NASTY = '*[_`~|]('.repeat(40);
const holdings = Array.from({ length: 50 }, () => ({ symbol: NASTY, chainLabel: NASTY, valueUsd: 1e9, portfolioPct: 99 }));

describe('Discord limits', () => {
  it.each<[string, Message]>([
    ['Solana token', solanaTokenMessage(MINT, { symbol: NASTY, organicScore: 1, organicScoreLabel: NASTY })],
    ['EVM token', evmTokenMessage(EVM, 'base', { symbol: NASTY, name: NASTY, chainLabel: 'Base' })],
    ['wallet', walletMessage(MINT, { holdings, byChain: holdings.map((h) => ({ ...h, chain: 'x' })), failedChains: [{ chain: 'monad' }] })],
    ['trader', traderMessage('x', { identity: { handle: NASTY, displayName: NASTY, wallets: { solana: [MINT, MINT], evm: EVM } }, portfolio: { topHoldings: holdings }, closedPositions: { best: { token: NASTY, realizedPnlUsd: 1 } } })],
    ['leaderboard', leaderboardMessage('7d', { stale: true, capturedAt: '2026-12-21T00:08:51Z', traders: Array.from({ length: 50 }, () => ({ handle: NASTY, pnlUsd: 1, trades: 1, followers: 1 })) })],
    ['smart money', smartMoneyMessage(1440, { matches: Array.from({ length: 50 }, () => ({ token: NASTY, tokenAddress: EVM, chain: 'robinhood', distinctTraders: 9, lastEntryAt: '2026-12-21T00:08:51Z', traders: [{ handle: NASTY }, { handle: NASTY }, { handle: NASTY }] })) })],
    ['help', helpMessage('https://discord.stalkchain.com/setup')],
    ['empty token', solanaTokenMessage(MINT, {})],
    ['empty wallet', walletMessage(MINT, {})],
    ['unknown trader', traderMessage('x', {})],
  ])('%s', (_name, m) => expectWithinLimits(m));
});

describe('md', () => {
  it('defuses links, mentions and formatting in names anyone can choose', () => {
    expect(md('[claim](https://evil.example)')).toBe('\\[claim\\]\\(https\\:\\/\\/evil\\.example\\)');
    expect(md('<@&123> **x**\n# y')).toBe('\\<\\@&123\\> \\*\\*x\\*\\* \\# y');
  });
});

describe('honest data', () => {
  it('says when a ranking is an old snapshot', () => {
    const m = leaderboardMessage('7d', { stale: true, capturedAt: '2026-12-21T00:00:00Z', traders: [{ handle: 'a' }] });
    expect(m.embeds[0].description).toContain('Not live: this ranking was captured <t:1797811200:R>');
  });

  it('does not report a silent feed as nobody buying', () => {
    expect(smartMoneyMessage(60, { alertsScanned: 0, matches: [] }).embeds[0].description).toContain('no trades for this window');
    expect(smartMoneyMessage(60, { alertsScanned: 9, minTraders: 3, matches: [] }).embeds[0].description).toContain('No token was bought by 3');
  });

  it('flags live mint and freeze authority', () => {
    const fields = solanaTokenMessage(MINT, { audit: { mintAuthorityDisabled: false, freezeAuthorityDisabled: true } }).embeds[0].fields!;
    expect(fields.find((f) => f.name === 'Mint authority')?.value).toBe('⚠️ Live');
    expect(fields.find((f) => f.name === 'Freeze authority')?.value).toBe('Revoked');
  });
});
