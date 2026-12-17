// The tool responses are typed only as ToolResult.data (free-form JSON) in openapi.json,
// so values are read by field name, breadth-first: the shallowest matching field wins.

type Json = unknown;

function* walk(root: Json, maxDepth = 6): Generator<[string, Json]> {
  let level: Json[] = [root];
  for (let depth = 0; depth < maxDepth && level.length; depth++) {
    const next: Json[] = [];
    for (const node of level) {
      if (Array.isArray(node)) {
        next.push(...node);
      } else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) {
          yield [k, v];
          if (v && typeof v === 'object') next.push(v);
        }
      }
    }
    level = next;
  }
}

function toNumber(v: Json): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** First numeric value under any of `keys` (case-insensitive), shallowest first. */
export function pickNumber(root: Json, keys: string[]): number | null {
  const wanted = new Set(keys.map((k) => k.toLowerCase()));
  for (const [k, v] of walk(root)) {
    if (wanted.has(k.toLowerCase())) {
      const n = toNumber(v);
      if (n !== null) return n;
    }
  }
  return null;
}

export function pickString(root: Json, keys: string[]): string | null {
  const wanted = new Set(keys.map((k) => k.toLowerCase()));
  for (const [k, v] of walk(root)) {
    if (wanted.has(k.toLowerCase()) && typeof v === 'string' && v.trim()) return v;
  }
  return null;
}

export function pickArray(root: Json, keys: string[]): unknown[] | null {
  const wanted = new Set(keys.map((k) => k.toLowerCase()));
  for (const [k, v] of walk(root)) {
    if (wanted.has(k.toLowerCase()) && Array.isArray(v)) return v;
  }
  return null;
}

/** Flags come as strings or objects ({label|message|code|name}); normalise to short strings. */
export function flagLabels(list: unknown[] | null): string[] {
  if (!list) return [];
  return list
    .map((f) => {
      if (typeof f === 'string') return f;
      if (f && typeof f === 'object') {
        const o = f as Record<string, unknown>;
        const label = o.label ?? o.message ?? o.title ?? o.name ?? o.code ?? o.flag;
        return typeof label === 'string' ? label : null;
      }
      return null;
    })
    .filter((s): s is string => !!s);
}

export interface TokenFacts {
  name: string | null;
  symbol: string | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  holders: number | null;
  trackedHolders: number | null;
  top10Pct: number | null;
  organicScore: number | null;
  riskScore: number | null;
  flags: string[];
  brief: string | null;
}

export function tokenFacts(data: Json): TokenFacts {
  let top10 = pickNumber(data, ['top10HoldersPercent', 'top10Percent', 'top10Pct', 'top10Share', 'top10']);
  // Percent fields come either as 0-1 fractions or 0-100 percentages; Notion's percent format wants a fraction.
  if (top10 !== null && top10 > 1) top10 = top10 / 100;
  return {
    name: pickString(data, ['name', 'tokenName']),
    symbol: pickString(data, ['symbol', 'ticker']),
    priceUsd: pickNumber(data, ['priceUsd', 'usdPrice', 'price_usd', 'price']),
    marketCapUsd: pickNumber(data, ['marketCapUsd', 'marketCap', 'mcapUsd', 'mcap']),
    holders: pickNumber(data, ['holderCount', 'totalHolders', 'holdersCount', 'onchainHolders', 'holders']),
    trackedHolders: pickNumber(data, [
      'trackedHolders',
      'trackedHolderCount',
      'kolHolders',
      'kolHolderCount',
      'kolCount',
      'trackedTraders',
      'smartMoneyHolders',
    ]),
    top10Pct: top10,
    organicScore: pickNumber(data, ['organicScore']),
    riskScore: pickNumber(data, ['riskScore']),
    flags: flagLabels(pickArray(data, ['flags', 'risks', 'warnings'])),
    brief: pickString(data, ['markdown', 'brief', 'summary']),
  };
}

export interface WalletFacts {
  totalUsd: number | null;
  topHoldings: string[];
}

export function walletFacts(data: Json): WalletFacts {
  const holdings = pickArray(data, ['tokens', 'holdings', 'balances', 'assets']) ?? [];
  const top = holdings
    .map((h) => {
      const sym = pickString(h, ['symbol', 'ticker', 'name']) ?? '?';
      const usd = pickNumber(h, ['valueUsd', 'usdValue', 'value_usd', 'value']);
      return { sym, usd: usd ?? 0 };
    })
    .sort((a, b) => b.usd - a.usd)
    .slice(0, 5)
    .map((h) => `${h.sym} ${formatUsd(h.usd)}`);
  return {
    totalUsd: pickNumber(data, ['totalUsd', 'totalValueUsd', 'totalValue', 'netWorthUsd', 'total']),
    topHoldings: top,
  };
}

export function formatUsd(n: number): string {
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
}

/** Solana mints are base58, 32-44 chars; EVM addresses are 0x + 40 hex. */
export function addressKind(addr: string): 'solana' | 'evm' | null {
  const a = addr.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'evm';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return 'solana';
  return null;
}
