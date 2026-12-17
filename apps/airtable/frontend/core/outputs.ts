import type { Chain } from './address';

export type InputKind = 'token' | 'wallet';

/** How a value should be shown when the target field is created by the extension. */
export type ValueType = 'usd' | 'price' | 'number' | 'percent' | 'boolean' | 'text';

export type SourceId = 'prices' | 'onchain' | 'quality' | 'kolHolders' | 'walletPnl' | 'portfolio';

export interface SourceDef {
  id: SourceId;
  tool: string;
  kind: InputKind;
  accepts: Chain[];
  /** How many addresses fit in one call (1 for per-address tools). */
  batchSize: number;
  /** Request body for a batch of addresses. */
  args(addresses: string[]): Record<string, unknown>;
  /** Split a response into per-address payloads. */
  split(addresses: string[], data: unknown): Map<string, unknown>;
  /** Published price from openapi.json (x-credits), used only when the live quote fails. */
  fallbackCredits: number;
}

export interface OutputDef {
  id: string;
  label: string;
  /** Name used when the extension creates the field. */
  fieldName: string;
  source: SourceId;
  valueType: ValueType;
  pick(data: unknown): unknown;
}

type Obj = Record<string, unknown>;

function get(data: unknown, path: string): unknown {
  let cur: unknown = data;
  for (const key of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Obj)[key];
  }
  return cur;
}

const single =
  () =>
  (addresses: string[], data: unknown): Map<string, unknown> =>
    new Map([[addresses[0], data]]);

export const SOURCES: Record<SourceId, SourceDef> = {
  prices: {
    id: 'prices',
    tool: 'stalkchain_token_prices',
    kind: 'token',
    accepts: ['solana'],
    batchSize: 50,
    args: (tokens) => ({ tokens }),
    split: (addresses, data) => {
      const rows = (get(data, 'tokens') as Obj[] | undefined) ?? [];
      const byMint = new Map<string, unknown>();
      for (const row of rows) if (typeof row?.mint === 'string') byMint.set(row.mint, row);
      return new Map(addresses.map((a) => [a, byMint.get(a)]));
    },
    fallbackCredits: 250,
  },
  onchain: {
    id: 'onchain',
    tool: 'stalkchain_token_onchain',
    kind: 'token',
    accepts: ['solana'],
    batchSize: 1,
    args: ([token]) => ({ token }),
    split: single(),
    fallbackCredits: 250,
  },
  quality: {
    id: 'quality',
    tool: 'stalkchain_token_quality',
    kind: 'token',
    accepts: ['solana'],
    batchSize: 1,
    args: ([token]) => ({ token }),
    split: single(),
    fallbackCredits: 250,
  },
  kolHolders: {
    id: 'kolHolders',
    tool: 'stalkchain_fomo_kol_holders',
    kind: 'token',
    accepts: ['solana', 'evm'],
    batchSize: 1,
    args: ([address]) => ({ address, limit: 5 }),
    split: single(),
    fallbackCredits: 500,
  },
  walletPnl: {
    id: 'walletPnl',
    tool: 'stalkchain_wallet_pnl',
    kind: 'wallet',
    accepts: ['solana'],
    batchSize: 1,
    // Holdings are not written to the table, and leaving them out halves the price (500 -> 250).
    args: ([wallet]) => ({ wallet, includeHoldings: false }),
    split: single(),
    fallbackCredits: 250,
  },
  portfolio: {
    id: 'portfolio',
    tool: 'stalkchain_wallet_portfolio',
    kind: 'wallet',
    accepts: ['solana', 'evm'],
    batchSize: 1,
    args: ([wallet]) => ({ wallet, minValueUsd: 1 }),
    split: single(),
    fallbackCredits: 500,
  },
};

function topHolding(data: unknown): unknown {
  const holdings = get(data, 'holdings');
  if (!Array.isArray(holdings) || holdings.length === 0) return null;
  const top = [...(holdings as Obj[])].sort((a, b) => Number(b.valueUsd ?? 0) - Number(a.valueUsd ?? 0))[0];
  return typeof top.symbol === 'string' ? top.symbol : null;
}

function riskFlags(data: unknown): unknown {
  const flags = get(data, 'risk.flags');
  if (!Array.isArray(flags)) return null;
  return (flags as Obj[])
    .map((f) => f.name)
    .filter((n): n is string => typeof n === 'string')
    .join(', ');
}

export const OUTPUTS: OutputDef[] = [
  // Tokens: one batched price call per 50 mints.
  { id: 'priceUsd', label: 'Price (USD)', fieldName: 'StalkChain price USD', source: 'prices', valueType: 'price', pick: (d) => get(d, 'priceUsd') },
  { id: 'change24h', label: '24h price change', fieldName: 'StalkChain 24h change', source: 'prices', valueType: 'percent', pick: (d) => get(d, 'change24hPercent') },
  { id: 'liquidityUsd', label: 'Liquidity (USD)', fieldName: 'StalkChain liquidity USD', source: 'prices', valueType: 'usd', pick: (d) => get(d, 'liquidityUsd') },
  // Tokens: on-chain safety.
  { id: 'symbol', label: 'Symbol', fieldName: 'StalkChain symbol', source: 'onchain', valueType: 'text', pick: (d) => get(d, 'symbol') },
  { id: 'holdersTotal', label: 'Total holders', fieldName: 'StalkChain holders', source: 'onchain', valueType: 'number', pick: (d) => get(d, 'holdersTotal') },
  { id: 'marketCapUsd', label: 'Market cap (USD)', fieldName: 'StalkChain market cap USD', source: 'onchain', valueType: 'usd', pick: (d) => get(d, 'marketCapUsd') },
  { id: 'riskScore', label: 'Risk score', fieldName: 'StalkChain risk score', source: 'onchain', valueType: 'number', pick: (d) => get(d, 'risk.score') },
  { id: 'riskFlags', label: 'Risk flags', fieldName: 'StalkChain risk flags', source: 'onchain', valueType: 'text', pick: riskFlags },
  { id: 'rugged', label: 'Flagged rugged', fieldName: 'StalkChain rugged', source: 'onchain', valueType: 'boolean', pick: (d) => get(d, 'risk.rugged') },
  { id: 'mintAuthorityActive', label: 'Mint authority live', fieldName: 'StalkChain mint authority live', source: 'onchain', valueType: 'boolean', pick: (d) => get(d, 'mintAuthorityActive') },
  { id: 'top10Percent', label: 'Top 10 holders share', fieldName: 'StalkChain top 10 share', source: 'onchain', valueType: 'percent', pick: (d) => get(d, 'concentration.top10Percent') },
  // Tokens: quality.
  { id: 'organicScore', label: 'Organic score', fieldName: 'StalkChain organic score', source: 'quality', valueType: 'number', pick: (d) => get(d, 'organicScore') },
  { id: 'organicLabel', label: 'Organic label', fieldName: 'StalkChain organic label', source: 'quality', valueType: 'text', pick: (d) => get(d, 'organicScoreLabel') },
  { id: 'verified', label: 'Verified', fieldName: 'StalkChain verified', source: 'quality', valueType: 'boolean', pick: (d) => get(d, 'verified') },
  // Tokens: tracked traders.
  { id: 'trackedHolders', label: 'Tracked traders holding', fieldName: 'StalkChain tracked holders', source: 'kolHolders', valueType: 'number', pick: (d) => get(d, 'trackedHolderCount') },
  { id: 'trackedValueUsd', label: 'Tracked traders value (USD)', fieldName: 'StalkChain tracked value USD', source: 'kolHolders', valueType: 'usd', pick: (d) => get(d, 'trackedValueUsd') },
  { id: 'trackedShare', label: 'Tracked share of holders', fieldName: 'StalkChain tracked share', source: 'kolHolders', valueType: 'percent', pick: (d) => get(d, 'trackedShareOfHoldersPct') },
  // Wallets: PnL (Solana).
  { id: 'realizedUsd', label: 'Realized PnL (USD)', fieldName: 'StalkChain realized PnL USD', source: 'walletPnl', valueType: 'usd', pick: (d) => get(d, 'realizedUsd') },
  { id: 'unrealizedUsd', label: 'Unrealized PnL (USD)', fieldName: 'StalkChain unrealized PnL USD', source: 'walletPnl', valueType: 'usd', pick: (d) => get(d, 'unrealizedUsd') },
  { id: 'totalPnlUsd', label: 'Total PnL (USD)', fieldName: 'StalkChain total PnL USD', source: 'walletPnl', valueType: 'usd', pick: (d) => get(d, 'totalPnlUsd') },
  { id: 'winRate', label: 'Win rate', fieldName: 'StalkChain win rate', source: 'walletPnl', valueType: 'percent', pick: (d) => get(d, 'winRatePercent') },
  { id: 'tokensTraded', label: 'Tokens traded', fieldName: 'StalkChain tokens traded', source: 'walletPnl', valueType: 'number', pick: (d) => get(d, 'tokensTraded') },
  // Wallets: portfolio (Solana + EVM).
  { id: 'portfolioUsd', label: 'Portfolio value (USD)', fieldName: 'StalkChain portfolio USD', source: 'portfolio', valueType: 'usd', pick: (d) => get(d, 'totalValueUsd') },
  { id: 'holdingCount', label: 'Holdings count', fieldName: 'StalkChain holdings', source: 'portfolio', valueType: 'number', pick: (d) => get(d, 'holdingCount') },
  { id: 'topHolding', label: 'Largest holding', fieldName: 'StalkChain top holding', source: 'portfolio', valueType: 'text', pick: topHolding },
];

export function outputsFor(kind: InputKind): OutputDef[] {
  return OUTPUTS.filter((o) => SOURCES[o.source].kind === kind);
}

export function outputById(id: string): OutputDef | undefined {
  return OUTPUTS.find((o) => o.id === id);
}
