import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchResearch, solanaSafety, toComment, toWidget } from '../src/research';
import { StalkChain } from '../src/stalkchain';
import { EVM, MINT, jsonResponse, mockFetch, toolResult } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const ONCHAIN = {
  name: 'Bonk',
  symbol: 'Bonk',
  priceUsd: 0.00002131,
  priceChange: { '1h': 0.4, '24h': 4.21 },
  marketCapUsd: 1_650_000_000,
  holders: 980_123,
  mintAuthority: null,
  freezeAuthority: null,
  risks: [],
};
const KOL = { trackedHolderCount: 12, trackedValueUsd: 45_300, holders: [{ handle: 'a' }] };

describe('fetchResearch (token, Solana)', () => {
  it('calls token_onchain + fomo_kol_holders with the user key and maps the fields', async () => {
    const calls = mockFetch((c) => {
      if (c.url.endsWith('/stalkchain_token_onchain')) return toolResult(ONCHAIN);
      if (c.url.endsWith('/stalkchain_fomo_kol_holders')) return toolResult(KOL);
      return undefined;
    });
    const res = await fetchResearch(new StalkChain('sc_user_key'), { kind: 'token', chain: 'solana', address: MINT }, new Date('2026-12-17T12:00:00Z'));
    expect(calls.map((c) => c.body)).toEqual([{ token: MINT }, { address: MINT, limit: 5 }]);
    for (const c of calls) {
      expect(c.method).toBe('POST');
      expect(c.headers.get('authorization')).toBe('Bearer sc_user_key');
    }
    expect(res).toMatchObject({
      kind: 'token',
      name: 'Bonk',
      priceUsd: 0.00002131,
      change24hPct: 4.21,
      marketCapUsd: 1_650_000_000,
      holders: 980_123,
      trackedHolders: 12,
      trackedValueUsd: 45_300,
      safety: { label: 'Authorities revoked', color: 'green' },
      fetchedAt: '2026-12-17T12:00:00.000Z',
    });

    const widget = toWidget(res, 'https://icon');
    expect(widget.template).toBe('summary_with_details_v0');
    expect(widget.metadata.title).toBe('$Bonk');
    expect(widget.metadata.fields).toEqual([
      { type: 'text_with_icon', name: 'Price', text: '$0.0000213 (+4.2% 24h)' },
      { type: 'text_with_icon', name: 'Market cap', text: '$1.65B' },
      { type: 'text_with_icon', name: 'Holders', text: '980,123' },
      { type: 'pill', name: 'Tracked traders holding', text: '12 · $45.3K', color: 'green' },
      { type: 'pill', name: 'Safety', text: 'Authorities revoked', color: 'green' },
    ]);
    expect(widget.metadata.footer).toEqual({ footer_type: 'updated', last_updated_at: '2026-12-17T12:00:00.000Z' });

    const comment = toComment(res);
    expect(comment).toContain('StalkChain research: $Bonk');
    expect(comment).toContain('Tracked traders holding: 12 ($45.3K)');
    expect(comment).toContain(`https://stalkchain.com/token/${MINT}`);
  });

  it('still answers when one of the two calls fails', async () => {
    mockFetch((c) => {
      if (c.url.endsWith('/stalkchain_token_onchain')) return jsonResponse({ error: { code: 'upstream', message: 'down' } }, 503);
      if (c.url.endsWith('/stalkchain_fomo_kol_holders')) return toolResult(KOL);
      return undefined;
    });
    const res = await fetchResearch(new StalkChain('sc_k'), { kind: 'token', chain: 'solana', address: MINT });
    expect(res).toMatchObject({ trackedHolders: 12, priceUsd: undefined, safety: undefined });
  });

  it('throws the StalkChain error when every call fails', async () => {
    mockFetch(() => jsonResponse({ error: { code: 'insufficient_credits', message: 'Out of credits' } }, 402));
    await expect(fetchResearch(new StalkChain('sc_k'), { kind: 'token', chain: 'solana', address: MINT })).rejects.toMatchObject({
      status: 402,
      code: 'insufficient_credits',
    });
  });
});

describe('fetchResearch (token, EVM)', () => {
  it('uses token_info with the chain and passes the chain to kol_holders', async () => {
    const calls = mockFetch((c) => {
      if (c.url.endsWith('/stalkchain_token_info')) return toolResult({ name: 'USD Coin', symbol: 'USDC', priceUsd: 1, marketCapUsd: 6e10 });
      if (c.url.endsWith('/stalkchain_fomo_kol_holders')) return toolResult({ trackedHolderCount: 0 });
      return undefined;
    });
    const res = await fetchResearch(new StalkChain('sc_k'), { kind: 'token', chain: 'base', address: EVM });
    expect(calls.map((c) => c.body)).toEqual([{ chain: 'base', address: EVM }, { address: EVM, limit: 5, chain: 'base' }]);
    const w = toWidget(res, 'i');
    expect(w.metadata.title).toBe('USD Coin ($USDC)');
    expect(w.metadata.subtitle).toBe('Base token');
    expect(w.metadata.fields).toContainEqual({ type: 'pill', name: 'Tracked traders holding', text: '0', color: 'cool-gray' });
    expect(w.metadata.fields.find((f) => f.name === 'Safety')).toBeUndefined();
  });
});

describe('fetchResearch (trader)', () => {
  it('calls fomo_trader_report and shows PnL, win rate and wallets', async () => {
    const calls = mockFetch((c) =>
      c.url.endsWith('/stalkchain_fomo_trader_report')
        ? toolResult({ displayName: 'Ansem Big', realizedPnlUsd: -12_500, winRate: 0.62, wallets: [{}, {}, {}] })
        : undefined,
    );
    const res = await fetchResearch(new StalkChain('sc_k'), { kind: 'trader', handle: 'ansem' });
    expect(calls[0]?.body).toEqual({ trader: 'ansem' });
    const w = toWidget(res, 'i');
    expect(w.metadata.title).toBe('Ansem Big (@ansem)');
    expect(w.metadata.fields).toEqual([
      { type: 'pill', name: 'Realized PnL', text: '-$12.5K', color: 'red' },
      { type: 'text_with_icon', name: 'Win rate', text: '62.0%' },
      { type: 'text_with_icon', name: 'Wallets', text: '3' },
    ]);
  });

  it('never renders an empty widget', () => {
    const w = toWidget({ kind: 'trader', resource: { kind: 'trader', handle: 'x' }, fetchedAt: 'now' }, 'i');
    expect(w.metadata.fields).toHaveLength(1);
  });
});

describe('solanaSafety', () => {
  it('flags rugged, live authorities and named risks', () => {
    expect(solanaSafety({ rugged: true })).toEqual({ label: 'Flagged rugged', color: 'red' });
    expect(solanaSafety({ mintAuthority: 'Abc', freezeAuthority: null })).toEqual({ label: 'Mint authority live', color: 'orange' });
    expect(solanaSafety({ mintAuthority: 'A', freezeAuthority: 'B' })?.label).toBe('Mint + freeze authority live');
    expect(solanaSafety({ mintAuthority: null, freezeAuthority: null, risks: [{}, {}] })).toEqual({ label: '2 named risks', color: 'yellow' });
    expect(solanaSafety({})).toBeUndefined();
  });
});
