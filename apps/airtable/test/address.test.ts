import { describe, expect, it } from 'vitest';
import { parseAddress } from '../frontend/core/address';

describe('parseAddress', () => {
  it('accepts Solana mints and wallets', () => {
    expect(parseAddress(' So11111111111111111111111111111111111111112 ')).toEqual({
      address: 'So11111111111111111111111111111111111111112',
      chain: 'solana',
    });
  });

  it('accepts EVM addresses and lower-cases them so duplicates collapse', () => {
    expect(parseAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')).toEqual({
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      chain: 'evm',
    });
  });

  it('rejects tickers, empty cells, base58-invalid characters and non-strings', () => {
    for (const v of ['BONK', '', '0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl', '0x123', null, 42, ['x']]) {
      expect(parseAddress(v)).toBeNull();
    }
  });
});
