import { describe, expect, it } from 'vitest';
import { firedAlertBlocks, helpBlocks, homeView, settingsModal, solanaTokenBlocks, traderBlocks, walletBlocks } from '../src/blocks';
import { usd } from '../src/format';
import { MINT } from './helpers';

// Slack Block Kit limits: 50 blocks per message, 10 fields per section, 150 chars per header, 3000 per text.
function checkLimits(blocks: any[]) {
  expect(blocks.length).toBeLessThanOrEqual(50);
  for (const b of blocks) {
    if (b.type === 'header') expect(b.text.text.length).toBeLessThanOrEqual(150);
    if (b.fields) expect(b.fields.length).toBeLessThanOrEqual(10);
    if (b.text?.text) expect(b.text.text.length).toBeLessThanOrEqual(3000);
    if (b.type === 'actions') expect(b.elements.length).toBeLessThanOrEqual(25);
  }
}

describe('cards', () => {
  it('renders a token StalkChain has not indexed', () => {
    const blocks = solanaTokenBlocks({ token: MINT, found: false });
    expect(JSON.stringify(blocks)).toContain('no quality data');
  });

  it('shows n/a for missing numbers instead of 0', () => {
    const blocks = solanaTokenBlocks({ token: MINT, symbol: 'X', organicScore: null, holders: null, partial: true });
    checkLimits(blocks);
    const s = JSON.stringify(blocks);
    expect(s).toContain('n/a');
    expect(s).toContain('partial data');
  });

  it('escapes Slack control characters from API text', () => {
    const blocks = traderBlocks('x', { identity: { handle: 'x' }, portfolio: { topHoldings: [{ symbol: '<!channel>', valueUsd: 1 }] } });
    expect(JSON.stringify(blocks)).toContain('&lt;!channel&gt;');
    expect(JSON.stringify(blocks)).not.toContain('<!channel>');
  });

  it('handles an unknown trader', () => {
    expect(JSON.stringify(traderBlocks('ghost', { identity: null }))).toContain('No tracked trader');
  });

  it('caps a large wallet to the top 8 holdings', () => {
    const holdings = Array.from({ length: 40 }, (_, i) => ({ symbol: `T${i}`, valueUsd: i, chain: 'solana' }));
    const blocks = walletBlocks({ wallet: MINT, holdings, totalValueUsd: 780 });
    checkLimits(blocks);
    const text = JSON.stringify(blocks);
    expect(text).toContain('*T39*');
    expect(text).not.toContain('*T31*');
  });

  it('formats fired alerts with the reason', () => {
    const m = firedAlertBlocks({ id: 'a1', kind: 'smart_money_buy', token: MINT, symbol: 'BONK', status: 'fired', firedAt: '2026-12-17T10:00:00.000Z', firedDetail: '$BONK: 3 tracked traders bought' });
    expect(m.text).toBe('StalkChain alert: Smart money buying on $BONK');
    expect(JSON.stringify(m.blocks)).toContain('3 tracked traders bought');
    checkLimits(m.blocks);
  });
});

describe('views', () => {
  it('help text has no raw angle brackets Slack would read as links', () => {
    const text = (helpBlocks()[0] as any).text.text as string;
    expect(text).toContain('&lt;mint&gt;');
    expect(text).not.toMatch(/<(?![#@!]|https?:)/);
  });

  it('home view never contains the API key', () => {
    const v = homeView({ connected: true, keyHint: 'sc_…abcd', credits: 5000, alertsChannel: 'C1', unfurls: true, feedEnabled: false, canEdit: true });
    const s = JSON.stringify(v);
    expect(s).toContain('sc_…abcd');
    expect(s).toContain('<#C1>');
    expect(s).toContain('disconnect');
  });

  it('settings modal keeps the current choices', () => {
    const m = settingsModal({ connected: true, alertsChannel: 'C1', unfurls: true, feedEnabled: true, feedMinUsd: 5000 });
    const s = JSON.stringify(m);
    expect(s).toContain('"initial_conversation":"C1"');
    expect(s).toContain('"initial_value":"5000"');
    expect(m.blocks.find((b: any) => b.block_id === 'api_key')).toMatchObject({ optional: true });
  });
});

describe('usd', () => {
  it.each([
    [1234567, '$1.23M'],
    [-2500, '-$2,500'],
    [0.000123, '$0.000123'],
    [0.000031, '$0.000031'],
    [null, 'n/a'],
  ])('%s -> %s', (v, s) => expect(usd(v)).toBe(s));
});
