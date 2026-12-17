import { describe, expect, it } from 'vitest';
import { extractMentions } from '../src/mentions';
import { MINT } from './helpers';

describe('extractMentions', () => {
  it('finds Solana mints and trader:handle mentions', () => {
    expect(extractMentions(`Check ${MINT} — trader:@Frank_D and trader: ana.sol`)).toEqual([
      { kind: 'trader', value: 'Frank_D' },
      { kind: 'trader', value: 'ana.sol' },
      { kind: 'token', value: MINT },
    ]);
  });

  it('finds a mint inside a Solscan link', () => {
    expect(extractMentions(`https://solscan.io/token/${MINT}`)).toEqual([{ kind: 'token', value: MINT }]);
  });

  it('ignores long words, EVM addresses, plain @mentions and emails', () => {
    const text = 'Antidisestablishmentarianismxyzabc implementations 0x6B175474E89094C44Da98b954EedeAC495271d0F @frank frank@trader.com';
    expect(extractMentions(text)).toEqual([]);
  });

  it('dedupes and caps at three mentions', () => {
    const many = `${MINT} ${MINT} trader:a1 trader:A1 trader:b2 trader:c3 trader:d4`;
    const out = extractMentions(many);
    expect(out).toHaveLength(3);
    expect(out.filter((m) => m.value.toLowerCase() === 'a1')).toHaveLength(1);
  });
});
