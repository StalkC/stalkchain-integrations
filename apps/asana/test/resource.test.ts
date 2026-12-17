import { describe, expect, it } from 'vitest';
import { detectInText, externalUrl, parseInput, resourceName, resourceUrl } from '../src/resource';
import { EVM, MINT, ORIGIN } from './helpers';

describe('parseInput', () => {
  it('reads Solana mints, chain-prefixed and bare 0x addresses, and handles', () => {
    expect(parseInput(MINT, ORIGIN)).toEqual({ kind: 'token', chain: 'solana', address: MINT });
    expect(parseInput(`base:${EVM}`, ORIGIN)).toEqual({ kind: 'token', chain: 'base', address: EVM });
    expect(parseInput(EVM, ORIGIN, 'robinhood')).toEqual({ kind: 'token', chain: 'robinhood', address: EVM });
    expect(parseInput('@Ansem', ORIGIN)).toEqual({ kind: 'trader', handle: 'ansem' });
  });

  it('rejects unknown chains and junk', () => {
    expect(parseInput(`solana:${EVM}`, ORIGIN)).toBeNull();
    expect(parseInput('not a token!', ORIGIN)).toBeNull();
    expect(parseInput('', ORIGIN)).toBeNull();
  });

  it('reads stalkchain.com, solscan, fomo.family and its own resource URLs', () => {
    expect(parseInput(`https://stalkchain.com/token/${MINT}`, ORIGIN)).toMatchObject({ chain: 'solana', address: MINT });
    expect(parseInput(`https://solscan.io/token/${MINT}`, ORIGIN)).toMatchObject({ address: MINT });
    expect(parseInput('https://fomo.family/ansem', ORIGIN)).toEqual({ kind: 'trader', handle: 'ansem' });
    const own = resourceUrl(ORIGIN, { kind: 'token', chain: 'base', address: EVM });
    expect(own).toBe(`${ORIGIN}/r/token/base/${EVM}`);
    expect(parseInput(own, ORIGIN)).toEqual({ kind: 'token', chain: 'base', address: EVM });
    expect(parseInput(`${ORIGIN}/r/trader/ansem`, ORIGIN)).toEqual({ kind: 'trader', handle: 'ansem' });
    expect(parseInput(`${ORIGIN}/r/token/base/${MINT}`, ORIGIN)).toBeNull();
    expect(parseInput('https://evil.example.com/r/trader/ansem', ORIGIN)).toBeNull();
  });
});

describe('detectInText', () => {
  it('finds URLs first, then prefixed and bare addresses, then handles', () => {
    expect(detectInText(`Check https://stalkchain.com/token/${MINT} today`, ORIGIN, 'ethereum')).toMatchObject({ address: MINT });
    expect(detectInText(`Research base:${EVM} pls`, ORIGIN, 'ethereum')).toMatchObject({ chain: 'base' });
    expect(detectInText(`CA ${EVM}`, ORIGIN, 'bsc')).toMatchObject({ chain: 'bsc', address: EVM });
    expect(detectInText(`CA: ${MINT}.`, ORIGIN, 'ethereum')).toMatchObject({ chain: 'solana', address: MINT });
    expect(detectInText('What is @ansem. buying', ORIGIN, 'ethereum')).toEqual({ kind: 'trader', handle: 'ansem' });
    expect(detectInText('email me at a@b.co', ORIGIN, 'ethereum')).toBeNull();
    expect(detectInText('nothing here', ORIGIN, 'ethereum')).toBeNull();
  });
});

describe('names and links', () => {
  it('builds readable names and external links', () => {
    expect(resourceName({ kind: 'token', chain: 'solana', address: MINT })).toBe('Solana token DezX…B263');
    expect(resourceName({ kind: 'trader', handle: 'ansem' })).toBe('@ansem on StalkChain');
    expect(externalUrl({ kind: 'token', chain: 'solana', address: MINT })).toBe(`https://stalkchain.com/token/${MINT}`);
    expect(externalUrl({ kind: 'trader', handle: 'ansem' })).toBe('https://fomo.family/ansem');
  });
});
