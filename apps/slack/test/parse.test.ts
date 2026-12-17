import { describe, expect, it } from 'vitest';
import { parseCommand, tokenFromUrl } from '../src/parse';
import { EVM, MINT } from './helpers';

describe('parseCommand', () => {
  it.each([
    ['', { type: 'help' }],
    ['help', { type: 'help' }],
    [`token ${MINT}`, { type: 'token', token: { kind: 'solana', mint: MINT } }],
    [`token ${EVM}`, { type: 'token', token: { kind: 'evm', address: EVM, chain: 'ethereum' } }],
    [`token ${EVM} bnb`, { type: 'token', token: { kind: 'evm', address: EVM, chain: 'bsc' } }],
    [`TOKEN ${EVM} Base`, { type: 'token', token: { kind: 'evm', address: EVM, chain: 'base' } }],
    [MINT, { type: 'token', token: { kind: 'solana', mint: MINT } }],
    ['trader @unipcs', { type: 'trader', handle: 'unipcs' }],
    [`wallet ${MINT}`, { type: 'wallet', address: MINT }],
    [`  wallet   ${EVM}  `, { type: 'wallet', address: EVM }],
  ])('%s', (text, expected) => {
    expect(parseCommand(text)).toEqual(expected);
  });

  it.each([
    ['token', 'Add a token address'],
    ['token 0x123', 'is not a Solana mint'],
    [`token ${EVM} polygon`, 'Unknown chain'],
    [`token ${MINT} base`, 'is not a Solana mint'],
    ['trader', 'Add a trader handle'],
    ['trader <script>', 'Add a trader handle'],
    ['wallet nope', 'is not a Solana or EVM wallet'],
    ['buy BONK', 'Unknown command'],
  ])('rejects %s', (text, message) => {
    const r = parseCommand(text);
    expect(r.type).toBe('invalid');
    expect((r as { message: string }).message).toContain(message);
  });
});

describe('tokenFromUrl', () => {
  it.each([
    [`https://stalkchain.com/token/${MINT}`, { kind: 'solana', mint: MINT }],
    [`https://www.stalkchain.com/token/${EVM}?chain=base`, { kind: 'evm', address: EVM, chain: 'base' }],
    [`https://solscan.io/token/${MINT}#holders`, { kind: 'solana', mint: MINT }],
    [`https://dexscreener.com/solana/${MINT}`, { kind: 'solana', mint: MINT }],
    [`https://dexscreener.com/hyperevm/${EVM}`, { kind: 'evm', address: EVM, chain: 'hyperliquid' }],
  ])('%s', (url, expected) => {
    expect(tokenFromUrl(url)).toEqual(expected);
  });

  it.each([
    `https://solscan.io/account/${MINT}`,
    `https://dexscreener.com/polygon/${EVM}`,
    'https://stalkchain.com/ai/claude',
    'not a url',
  ])('ignores %s', (url) => {
    expect(tokenFromUrl(url)).toBeUndefined();
  });
});
