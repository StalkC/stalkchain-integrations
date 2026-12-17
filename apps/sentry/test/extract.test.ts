import { describe, expect, it } from 'vitest';
import { extractTargets, parseAddresses, parseExtraKeys } from '../src/extract';
import { MINT, WALLET } from './helpers';

describe('extractTargets', () => {
  it('reads webhook-shaped tags ([key, value] pairs)', () => {
    const event = { tags: [['browser', 'Chrome'], ['token.mint', MINT], ['wallet', WALLET]] };
    expect(extractTargets(event)).toEqual([
      { address: MINT, role: 'token', source: 'tag token.mint' },
      { address: WALLET, role: 'wallet', source: 'tag wallet' },
    ]);
  });

  it('reads REST-shaped tags ({key, value} objects) and nested contexts', () => {
    const event = { tags: [{ key: 'level', value: 'error' }], contexts: { trade: { inputMint: MINT, signer: WALLET, requestId: 'Abcdefghijkmnopqrstuvwxyz123456789' } } };
    expect(extractTargets(event)).toEqual([
      { address: MINT, role: 'token', source: 'context trade.inputMint' },
      { address: WALLET, role: 'wallet', source: 'context trade.signer' },
    ]);
  });

  it('treats user.id as a wallet when it is a Solana address', () => {
    expect(extractTargets({ user: { id: WALLET, ip_address: '1.2.3.4' } })).toEqual([{ address: WALLET, role: 'wallet', source: 'user user.id' }]);
  });

  it('ignores programs, wrapped SOL, stablecoins and hex ids', () => {
    const event = {
      tags: [
        ['program', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'],
        ['mint', 'So11111111111111111111111111111111111111112'],
        ['token', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
        ['event_id', 'e4874d664c3540c1a32eab185f12c5ab'],
      ],
    };
    expect(extractTargets(event)).toEqual([]);
  });

  it('scans exception messages only when asked, with role unknown', () => {
    const event = { exception: { values: [{ type: 'Error', value: `Swap failed for mint ${MINT}: slippage exceeded` }] } };
    expect(extractTargets(event)).toEqual([]);
    expect(extractTargets(event, { scanMessages: true })).toEqual([{ address: MINT, role: 'unknown', source: 'message exception' }]);
    const api = { entries: [{ type: 'exception', data: { values: [{ value: `owner ${WALLET} frozen` }] } }] };
    expect(extractTargets(api, { scanMessages: true })[0]?.address).toBe(WALLET);
  });

  it('honors user-defined extra keys, dedupes and caps the count', () => {
    const event = { tags: [['order.asset', MINT], ['token', MINT]], contexts: { buyer: { id: WALLET } } };
    const t = extractTargets(event, { extraKeys: parseExtraKeys('order.asset=token, buyer.id=wallet'), limit: 5 });
    expect(t).toEqual([
      { address: MINT, role: 'token', source: 'tag order.asset' },
      { address: WALLET, role: 'wallet', source: 'context buyer.id' },
    ]);
    expect(extractTargets(event, { limit: 1 })).toHaveLength(1);
  });
});

describe('parseAddresses / parseExtraKeys', () => {
  it('pulls up to N addresses from free text', () => {
    expect(parseAddresses(`${MINT}\n${WALLET}, ${MINT}`, 'unknown')).toHaveLength(2);
    expect(parseAddresses('nothing here', 'token')).toEqual([]);
  });

  it('parses key=role pairs', () => {
    expect(parseExtraKeys('a.mint=token,\n b = wallet, c')).toEqual([
      { key: 'a.mint', role: 'token' },
      { key: 'b', role: 'wallet' },
      { key: 'c', role: 'unknown' },
    ]);
  });
});
