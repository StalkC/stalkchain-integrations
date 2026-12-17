// Runs a lookup against the StalkChain API and renders it as Block Kit.
import type { AnyMessageBlock } from 'slack-cloudflare-workers';
import {
  errorBlocks,
  evmTokenBlocks,
  solanaTokenBlocks,
  traderBlocks,
  walletBlocks,
  type TokenInfo,
  type TokenQuality,
  type TraderReport,
  type WalletPortfolio,
} from './blocks';
import type { TokenRef } from './parse';
import { StalkChain, StalkChainError } from './stalkchain';

export type Lookup = { type: 'token'; token: TokenRef } | { type: 'trader'; handle: string } | { type: 'wallet'; address: string };

export async function tokenBlocks(client: StalkChain, token: TokenRef): Promise<AnyMessageBlock[]> {
  if (token.kind === 'solana') {
    const r = await client.call<TokenQuality>('stalkchain_token_quality', { token: token.mint });
    return solanaTokenBlocks({ ...r.data, token: r.data?.token ?? token.mint }, r.credits);
  }
  const r = await client.call<TokenInfo>('stalkchain_token_info', { chain: token.chain, address: token.address });
  return evmTokenBlocks({ ...r.data, address: r.data?.address ?? token.address }, token.chain, r.credits);
}

export async function runLookup(client: StalkChain, lookup: Lookup): Promise<AnyMessageBlock[]> {
  switch (lookup.type) {
    case 'token':
      return tokenBlocks(client, lookup.token);
    case 'trader': {
      const r = await client.call<TraderReport>('stalkchain_fomo_trader_report', { trader: lookup.handle });
      return traderBlocks(lookup.handle, r.data ?? {}, r.credits);
    }
    case 'wallet': {
      const r = await client.call<WalletPortfolio>('stalkchain_wallet_portfolio', { wallet: lookup.address });
      return walletBlocks({ ...r.data, wallet: r.data?.wallet ?? lookup.address }, r.credits);
    }
  }
}

/** Turns an API failure into a message the user can act on. */
export function lookupErrorBlocks(e: unknown): AnyMessageBlock[] {
  if (e instanceof StalkChainError) {
    if (e.status === 401 || e.status === 403) {
      return errorBlocks('StalkChain rejected this workspace’s API key. An admin can connect a new key from the StalkChain app’s Home tab.');
    }
    if (e.status === 402) {
      return errorBlocks('This workspace’s StalkChain key is out of credits. Top up at https://data.stalkchain.com/dashboard.', e.nextSteps);
    }
    return errorBlocks(`StalkChain could not answer: ${e.message}`, e.nextSteps);
  }
  return errorBlocks('StalkChain could not answer right now. Try again in a minute.');
}
