// Parses `/stalkchain ...` text and token links into lookups.
export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** Chains `stalkchain_token_info` accepts for 0x tokens. */
export const EVM_CHAINS = ['ethereum', 'base', 'bsc', 'robinhood', 'monad', 'hyperliquid'] as const;
export type EvmChain = (typeof EVM_CHAINS)[number];

const CHAIN_ALIASES: Record<string, EvmChain> = {
  eth: 'ethereum',
  ethereum: 'ethereum',
  base: 'base',
  bsc: 'bsc',
  bnb: 'bsc',
  robinhood: 'robinhood',
  rh: 'robinhood',
  monad: 'monad',
  hyperliquid: 'hyperliquid',
  hyperevm: 'hyperliquid',
  hl: 'hyperliquid',
};

export function toEvmChain(name: string | undefined): EvmChain | undefined {
  return name ? CHAIN_ALIASES[name.toLowerCase()] : undefined;
}

export type TokenRef = { kind: 'solana'; mint: string } | { kind: 'evm'; address: string; chain: EvmChain };

export type Command =
  | { type: 'help' }
  | { type: 'token'; token: TokenRef }
  | { type: 'trader'; handle: string }
  | { type: 'wallet'; address: string }
  | { type: 'invalid'; message: string };

export function toTokenRef(address: string, chain?: string): TokenRef | undefined {
  if (EVM_ADDRESS.test(address)) {
    const evmChain = chain === undefined ? 'ethereum' : toEvmChain(chain);
    return evmChain ? { kind: 'evm', address, chain: evmChain } : undefined;
  }
  if (SOLANA_ADDRESS.test(address) && (chain === undefined || chain.toLowerCase() === 'solana')) {
    return { kind: 'solana', mint: address };
  }
  return undefined;
}

export function parseCommand(text: string): Command {
  const [rawSub, ...rest] = text.trim().split(/\s+/).filter(Boolean);
  const sub = rawSub?.toLowerCase();
  const arg = rest[0];
  if (!sub || sub === 'help') return { type: 'help' };

  if (sub === 'token') {
    if (!arg) return { type: 'invalid', message: 'Add a token address: `/stalkchain token <mint>`' };
    const chain = rest[1];
    if (chain && !toEvmChain(chain) && chain.toLowerCase() !== 'solana') {
      return { type: 'invalid', message: `Unknown chain \`${chain}\`. Use one of: solana, ${EVM_CHAINS.join(', ')}.` };
    }
    const token = toTokenRef(arg, chain);
    return token
      ? { type: 'token', token }
      : { type: 'invalid', message: `\`${arg}\` is not a Solana mint or a 0x token address.` };
  }

  if (sub === 'trader') {
    const handle = arg?.replace(/^@/, '');
    if (!handle || !/^[A-Za-z0-9_.-]{1,64}$/.test(handle)) {
      return { type: 'invalid', message: 'Add a trader handle: `/stalkchain trader <handle>`' };
    }
    return { type: 'trader', handle };
  }

  if (sub === 'wallet') {
    if (!arg) return { type: 'invalid', message: 'Add a wallet address: `/stalkchain wallet <address>`' };
    return SOLANA_ADDRESS.test(arg) || EVM_ADDRESS.test(arg)
      ? { type: 'wallet', address: arg }
      : { type: 'invalid', message: `\`${arg}\` is not a Solana or EVM wallet address.` };
  }

  // A bare address is read as a token lookup.
  const bare = toTokenRef(rawSub!);
  if (bare) return { type: 'token', token: bare };
  return { type: 'invalid', message: `Unknown command \`${rawSub}\`. Try \`/stalkchain help\`.` };
}

const DEXSCREENER_CHAINS: Record<string, string> = {
  solana: 'solana',
  ethereum: 'ethereum',
  base: 'base',
  bsc: 'bsc',
  monad: 'monad',
  hyperevm: 'hyperliquid',
  robinhood: 'robinhood',
};

/**
 * The token a shared link points at, for the unfurl domains in manifest.yaml:
 * stalkchain.com/token/<address>, solscan.io/token/<mint>, dexscreener.com/<chain>/<address>.
 * DexScreener links often carry a pool address rather than the token; the lookup then
 * fails and the link is left without a card.
 */
export function tokenFromUrl(raw: string): TokenRef | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  const host = url.hostname.replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);

  if (host === 'stalkchain.com' && parts[0] === 'token' && parts[1]) {
    return toTokenRef(parts[1], url.searchParams.get('chain') ?? undefined);
  }
  if (host === 'solscan.io' && parts[0] === 'token' && parts[1]) {
    return toTokenRef(parts[1], 'solana');
  }
  if (host === 'dexscreener.com' && parts[0] && parts[1]) {
    const chain = DEXSCREENER_CHAINS[parts[0].toLowerCase()];
    return chain ? toTokenRef(parts[1], chain) : undefined;
  }
  return undefined;
}
