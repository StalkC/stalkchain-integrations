import { code, explorerUrl, num, plain, shortAddr, str, usd } from './format';
import type { Mention } from './mentions';
import { dataOf, StalkChainError, type StalkChain } from './stalkchain';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** Credit caps per call (X-Max-Credits): the listed price of each tool, so a price change is refused, not charged. */
export const CREDIT_CAPS = {
  stalkchain_token_quality: 250,
  stalkchain_fomo_kol_holders: 500,
  stalkchain_fomo_trader_report: 1000,
} as const;

export interface Research {
  comment: string;
  attachment?: { title: string; subtitle?: string; url: string; metadata: Record<string, unknown> };
}

function humanKey(k: string): string {
  const words = k
    .replace(/(Usd|Pct|Percent|Percentage)$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\bpnl\b/g, 'PnL')
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function fmtValue(k: string, v: unknown): string | undefined {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (/usd$/i.test(k)) return usd(v);
  if (/(pct|percent|percentage)$/i.test(k)) {
    const n = num(v);
    return n === undefined ? undefined : `${n.toFixed(n < 10 ? 2 : 1)}%`;
  }
  const s = str(v);
  return s === undefined ? undefined : plain(s, 120);
}

/**
 * Turn a tool's `data` into "- Key: value" lines: preferred keys first, then other scalar fields
 * (one nested level), skipping noise. Tool outputs evolve, so this reads what is there instead of
 * depending on an exact schema.
 */
export function summarize(data: unknown, preferred: string[], maxLines = 10): string[] {
  if (!isObj(data)) return [];
  const flat: [string, unknown][] = [];
  for (const [k, v] of Object.entries(data)) {
    if (isObj(v)) for (const [k2, v2] of Object.entries(v)) flat.push([k2, v2]);
    else flat.push([k, v]);
  }
  const skip = /^(id|userId|symbol|ticker|name|logo|image|icon|url|address|mint|token|chainId|networkId|generatedAt|meta|credits|notes)$/i;
  const rank = (k: string) => {
    const i = preferred.findIndex((p) => p.toLowerCase() === k.toLowerCase());
    return i === -1 ? preferred.length : i;
  };
  const lines: string[] = [];
  const used = new Set<string>();
  for (const [k, v] of flat.sort((a, b) => rank(a[0]) - rank(b[0]))) {
    if (skip.test(k) || used.has(k) || Array.isArray(v) || v === null) continue;
    const f = fmtValue(k, v);
    if (f === undefined) continue;
    used.add(k);
    lines.push(`- ${humanKey(k)}: ${f}`);
    if (lines.length >= maxLines) break;
  }
  return lines;
}

function topHolders(data: unknown, n = 5): string[] {
  if (!isObj(data)) return [];
  const list = [data.topHolders, data.holders, data.trackedHolders].find(Array.isArray) as unknown[] | undefined;
  if (!list) return [];
  return list
    .filter(isObj)
    .slice(0, n)
    .map((h) => {
      const name = str(h.handle) ?? str(h.trader) ?? str(h.username) ?? str(h.name) ?? (str(h.wallet) ? shortAddr(str(h.wallet)!) : '?');
      const value = usd(h.valueUsd) ?? usd(h.usdValue) ?? usd(h.balanceUsd);
      return `  - ${plain(name, 40)}${value ? `: ${value}` : ''}`;
    });
}

function errorLine(tool: string, err: unknown): string {
  if (err instanceof StalkChainError) {
    const hint = err.code === 'insufficient_credits' || err.status === 402 ? ' Top up at https://data.stalkchain.com/dashboard.' : '';
    return `- ${tool}: unavailable (${plain(err.code, 60)}: ${plain(err.message, 200)}).${hint}`;
  }
  return `- ${tool}: unavailable.`;
}

const FOOTER = '\n\n---\nStalkChain research using this workspace\'s StalkChain key. Research data, not financial advice.';

async function settle<T>(p: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  try {
    return { ok: true, value: await p };
  } catch (error) {
    return { ok: false, error };
  }
}

export async function researchToken(sc: StalkChain, mint: string): Promise<Research> {
  const [quality, holders] = await Promise.all([
    settle(sc.call('stalkchain_token_quality', { token: mint }, { maxCredits: CREDIT_CAPS.stalkchain_token_quality })),
    settle(sc.call('stalkchain_fomo_kol_holders', { address: mint, limit: 5 }, { maxCredits: CREDIT_CAPS.stalkchain_fomo_kol_holders })),
  ]);
  const q = quality.ok ? dataOf(quality.value) : undefined;
  const h = holders.ok ? dataOf(holders.value) : undefined;
  const symbol = (isObj(q) && (str(q.symbol) ?? str(q.ticker))) || (isObj(h) && (str(h.symbol) ?? str(h.ticker))) || undefined;
  const name = symbol ? `$${plain(symbol, 20)}` : shortAddr(mint);

  const qualityLines = quality.ok
    ? summarize(q, ['organicScore', 'organicScoreLabel', 'isVerified', 'verified', 'mintAuthorityDisabled', 'freezeAuthorityDisabled', 'topHoldersPercentage', 'devBalancePercentage', 'devMints'])
    : [errorLine('Token quality', quality.error)];
  const holderLines = holders.ok
    ? [...summarize(h, ['trackedHolderCount', 'trackedValueUsd', 'trackedShareOfHoldersPct', 'totalHolders', 'holders', 'top10HoldersPercent'], 6), ...topHolders(h)]
    : [errorLine('Smart-money holders', holders.error)];

  const url = explorerUrl(mint, 'solana')!;
  const comment = [
    `**StalkChain research: ${name}** (${code(mint)}) · [Solscan](${url})`,
    '',
    '**Token quality**',
    ...(qualityLines.length ? qualityLines : ['- No data returned.']),
    '',
    '**Tracked traders holding it**',
    ...(holderLines.length ? holderLines : ['- No tracked traders hold it.']),
  ].join('\n') + FOOTER;

  const attributes = [...qualityLines, ...holderLines]
    .filter((l) => l.startsWith('- ') && l.includes(': '))
    .slice(0, 8)
    .map((l) => {
      const [k, ...rest] = l.slice(2).split(': ');
      return { name: k!, value: rest.join(': ') };
    });
  const tracked = isObj(h) ? num(h.trackedHolderCount) : undefined;
  return {
    comment,
    attachment: {
      title: `StalkChain: ${name}`,
      subtitle: tracked !== undefined ? `${tracked} tracked traders hold it` : 'Solana token research',
      url,
      metadata: { title: `StalkChain research: ${name}`, attributes, mint, source: 'stalkchain' },
    },
  };
}

export async function researchTrader(sc: StalkChain, handle: string): Promise<Research> {
  const report = await settle(sc.call('stalkchain_fomo_trader_report', { trader: handle }, { maxCredits: CREDIT_CAPS.stalkchain_fomo_trader_report }));
  const d = report.ok ? dataOf(report.value) : undefined;
  const lines = report.ok
    ? summarize(d, ['handle', 'displayName', 'pnlUsd', 'realizedPnlUsd', 'winRate', 'winRatePct', 'trades', 'closedPositions', 'followers', 'holdingsUsd', 'balanceUsd'], 12)
    : [errorLine('Trader report', report.error)];
  const comment = [
    `**StalkChain trader report: @${plain(handle, 40)}**`,
    '',
    ...(lines.length ? lines : ['- No data returned.']),
  ].join('\n') + FOOTER;
  return { comment };
}

export function research(sc: StalkChain, m: Mention): Promise<Research> {
  return m.kind === 'token' ? researchToken(sc, m.value) : researchTrader(sc, m.value);
}
