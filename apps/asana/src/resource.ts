// What a user can attach to a task: a token (Solana mint or EVM contract) or a tracked trader.

export const EVM_CHAINS = ['robinhood', 'ethereum', 'base', 'bsc', 'monad', 'hyperliquid'] as const;
export type EvmChain = (typeof EVM_CHAINS)[number];
export type Chain = 'solana' | EvmChain;

export type Resource =
  | { kind: 'token'; chain: Chain; address: string }
  | { kind: 'trader'; handle: string };

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HANDLE = /^@?([A-Za-z0-9_.]{2,40})$/;

export const CHAIN_LABEL: Record<Chain, string> = {
  solana: 'Solana',
  robinhood: 'Robinhood Chain',
  ethereum: 'Ethereum',
  base: 'Base',
  bsc: 'BNB Chain',
  monad: 'Monad',
  hyperliquid: 'HyperEVM',
};

export function isEvmChain(c: string): c is EvmChain {
  return (EVM_CHAINS as readonly string[]).includes(c);
}

/**
 * Parse what the user typed into the lookup or form:
 * a Solana mint, `chain:0x...`, a bare 0x address (defaultEvmChain), `@handle`,
 * or a stalkchain.com / solscan.io / fomo.family / own resource URL.
 */
export function parseInput(raw: string, origin: string, defaultEvmChain: EvmChain = 'ethereum'): Resource | null {
  const input = raw.trim();
  if (!input) return null;

  if (/^https?:\/\//i.test(input)) return parseUrl(input, origin);

  const prefixed = /^([a-z]+):(0x[0-9a-fA-F]{40})$/.exec(input);
  if (prefixed) {
    const chain = prefixed[1] ?? '';
    return isEvmChain(chain) ? { kind: 'token', chain, address: prefixed[2] ?? '' } : null;
  }
  if (EVM_ADDRESS.test(input)) return { kind: 'token', chain: defaultEvmChain, address: input };
  if (SOLANA_MINT.test(input)) return { kind: 'token', chain: 'solana', address: input };
  const handle = HANDLE.exec(input);
  if (handle) return { kind: 'trader', handle: (handle[1] ?? '').toLowerCase() };
  return null;
}

function parseUrl(input: string, origin: string): Resource | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const own = new URL(origin);
  if (url.host === own.host && parts[0] === 'r') {
    if (parts[1] === 'token' && parts.length === 4) {
      const chain = parts[2] ?? '';
      const address = parts[3] ?? '';
      if (chain === 'solana' && SOLANA_MINT.test(address)) return { kind: 'token', chain, address };
      if (isEvmChain(chain) && EVM_ADDRESS.test(address)) return { kind: 'token', chain, address };
      return null;
    }
    if (parts[1] === 'trader' && parts.length === 3) {
      const h = HANDLE.exec(parts[2] ?? '');
      return h ? { kind: 'trader', handle: (h[1] ?? '').toLowerCase() } : null;
    }
    return null;
  }
  const host = url.host.replace(/^www\./, '');
  if ((host === 'stalkchain.com' || host === 'solscan.io') && parts[0] === 'token' && SOLANA_MINT.test(parts[1] ?? '')) {
    return { kind: 'token', chain: 'solana', address: parts[1] ?? '' };
  }
  if (host === 'fomo.family' && parts.length === 1) {
    const h = HANDLE.exec(parts[0] ?? '');
    return h ? { kind: 'trader', handle: (h[1] ?? '').toLowerCase() } : null;
  }
  return null;
}

/** The URL attached to the Asana task; the widget's match_resource_url_pattern points here. */
export function resourceUrl(origin: string, r: Resource): string {
  return r.kind === 'token'
    ? `${origin}/r/token/${r.chain}/${r.address}`
    : `${origin}/r/trader/${encodeURIComponent(r.handle)}`;
}

/** Where "Open in StalkChain" lands for a human (the /r/ URL redirects here). */
export function externalUrl(r: Resource): string {
  if (r.kind === 'trader') return `https://fomo.family/${encodeURIComponent(r.handle)}`;
  if (r.chain === 'solana') return `https://stalkchain.com/token/${r.address}`;
  return `https://dexscreener.com/search?q=${r.address}`;
}

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

export function resourceName(r: Resource): string {
  return r.kind === 'trader'
    ? `@${r.handle} on StalkChain`
    : `${CHAIN_LABEL[r.chain]} token ${shortAddress(r.address)}`;
}

export function cacheKey(r: Resource): string {
  return r.kind === 'trader' ? `trader:${r.handle}` : `token:${r.chain}:${r.address}`;
}

/** Find the first token or trader mentioned in free text (task name + notes), for the rule action. */
export function detectInText(text: string, origin: string, defaultEvmChain: EvmChain): Resource | null {
  for (const m of text.matchAll(/https?:\/\/[^\s)>\]]+/g)) {
    const r = parseUrl(m[0], origin);
    if (r) return r;
  }
  const prefixed = /\b([a-z]+:0x[0-9a-fA-F]{40})\b/.exec(text);
  if (prefixed) {
    const r = parseInput(prefixed[1] ?? '', origin, defaultEvmChain);
    if (r) return r;
  }
  const evm = /\b0x[0-9a-fA-F]{40}\b/.exec(text);
  if (evm) return { kind: 'token', chain: defaultEvmChain, address: evm[0] };
  const sol = /(?<![A-Za-z0-9])[1-9A-HJ-NP-Za-km-z]{32,44}(?![A-Za-z0-9])/.exec(text);
  if (sol) return { kind: 'token', chain: 'solana', address: sol[0] };
  const handle = /(?<![\w@])@([A-Za-z0-9_.]{2,40})/.exec(text);
  if (handle) return { kind: 'trader', handle: (handle[1] ?? '').replace(/\.$/, '').toLowerCase() };
  return null;
}
