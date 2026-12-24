// Turns slash-command options into a StalkChain lookup, runs it and renders the answer.
import {
  errorMessage,
  evmTokenMessage,
  leaderboardMessage,
  smartMoneyMessage,
  solanaTokenMessage,
  traderMessage,
  walletMessage,
  type Leaderboard,
  type Message,
  type SmartMoney,
  type TokenInfo,
  type TokenQuality,
  type TraderReport,
  type WalletPortfolio,
} from './messages';
import { StalkChain, StalkChainError } from './stalkchain';

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HANDLE = /^[A-Za-z0-9_.-]{1,64}$/;

export type Lookup =
  | { type: 'token'; address: string; chain?: string }
  | { type: 'wallet'; address: string }
  | { type: 'trader'; handle: string }
  | { type: 'traders'; window: string }
  | { type: 'smart-money'; windowMinutes: number; chain?: string };

export type Options = Record<string, string | number | boolean | undefined>;

/** Returns the lookup, a message explaining bad input, or undefined for commands that are not lookups. */
export function parseLookup(command: string, options: Options): Lookup | { type: 'invalid'; message: string } | undefined {
  const text = (name: string) => String(options[name] ?? '').trim();
  const invalid = (message: string) => ({ type: 'invalid' as const, message });
  // Discord only sends chain and window values listed in manifest.json.
  const chain = text('chain') || undefined;

  switch (command) {
    case 'token': {
      const address = text('address');
      if (EVM_ADDRESS.test(address)) return { type: 'token', address, chain: chain ?? 'ethereum' };
      if (!SOLANA_ADDRESS.test(address)) return invalid('That is not a token address. Paste a Solana mint or a 0x contract address, not a ticker.');
      return chain ? invalid('`chain` is only for 0x addresses. Leave it empty for a Solana mint.') : { type: 'token', address };
    }
    case 'wallet': {
      const address = text('address');
      return SOLANA_ADDRESS.test(address) || EVM_ADDRESS.test(address)
        ? { type: 'wallet', address }
        : invalid('That is not a wallet address. Paste a Solana or 0x address.');
    }
    case 'trader': {
      const handle = text('handle').replace(/^@/, '');
      return HANDLE.test(handle) ? { type: 'trader', handle } : invalid('That is not a trader handle. Try one like `unipcs`.');
    }
    case 'traders':
      return { type: 'traders', window: text('window') || '7d' };
    case 'smart-money':
      return { type: 'smart-money', windowMinutes: Number(options.window ?? 60), chain };
    default:
      return undefined;
  }
}

export async function runLookup(client: StalkChain, lookup: Lookup): Promise<Message> {
  switch (lookup.type) {
    case 'token': {
      const { address, chain } = lookup;
      if (chain) {
        const r = await client.call<TokenInfo>('stalkchain_token_info', { chain, address });
        return evmTokenMessage(address, chain, r.data, r.credits);
      }
      const r = await client.call<TokenQuality>('stalkchain_token_quality', { token: address });
      return solanaTokenMessage(address, r.data, r.credits);
    }
    case 'wallet': {
      const r = await client.call<WalletPortfolio>('stalkchain_wallet_portfolio', { wallet: lookup.address });
      return walletMessage(lookup.address, r.data, r.credits);
    }
    case 'trader': {
      const r = await client.call<TraderReport>('stalkchain_fomo_trader_report', { trader: lookup.handle });
      return traderMessage(lookup.handle, r.data, r.credits);
    }
    case 'traders': {
      const r = await client.call<Leaderboard>('stalkchain_fomo_leaderboard', { window: lookup.window, limit: 10 });
      return leaderboardMessage(lookup.window, r.data, r.credits);
    }
    case 'smart-money': {
      const { windowMinutes, chain } = lookup;
      const r = await client.call<SmartMoney>('stalkchain_fomo_multi_trader_entries', {
        windowMinutes,
        limit: 10,
        // This tool calls Ethereum "eth"; every other chain name matches the token command's.
        ...(chain ? { chain: chain === 'ethereum' ? 'eth' : chain } : {}),
      });
      return smartMoneyMessage(windowMinutes, r.data, r.credits);
    }
  }
}

/** Turns a failed lookup into something the reader can act on. */
export function lookupError(e: unknown, whose: 'your' | 'this server’s'): Message {
  if (e instanceof StalkChainError) {
    if (e.status === 401 || e.status === 403) {
      const target = whose === 'your' ? 'me' : 'server';
      return errorMessage(`StalkChain rejected ${whose} API key. It may have been revoked. Connect a new one with \`/stalkchain connect for:${target}\`.`);
    }
    if (e.status === 402) return errorMessage(`${whose === 'your' ? 'Your' : 'This server’s'} StalkChain key is out of credits. The key’s owner can check the balance at https://data.stalkchain.com/dashboard.`);
    if (e.status === 429) return errorMessage('StalkChain is getting too many requests from this key. Try again in a minute.');
    if (e.status < 500) return errorMessage(`StalkChain could not answer: ${e.message.slice(0, 300)}`);
  }
  return errorMessage('StalkChain could not answer right now. Try again in a minute.');
}
