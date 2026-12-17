// Turn addresses found in a Sentry event into StalkChain findings a developer can act on.

import type { Target } from './extract';
import { StalkChainError, type ToolResult } from './stalkchain';

export type CallTool = (tool: string, args: Record<string, unknown>) => Promise<ToolResult>;

export interface EnrichOptions {
  /** Add the deployer's launch history (stalkchain_token_deployer, 1,500 credits a token). */
  deployer: boolean;
  /** Check wallet age and funding (stalkchain_wallet_funding, one call for all wallets). */
  wallets: boolean;
}

export type Level = 'high' | 'medium' | 'ok' | 'info';

export interface Signal {
  level: Level;
  text: string;
}

export interface TokenFinding {
  kind: 'token';
  address: string;
  source: string;
  name: string | null;
  symbol: string | null;
  signals: Signal[];
  facts: Array<[string, string]>;
  notes: string[];
  errors: string[];
}

export interface WalletFinding {
  kind: 'wallet';
  address: string;
  source: string;
  signals: Signal[];
  facts: Array<[string, string]>;
  notes: string[];
  errors: string[];
}

export type Finding = TokenFinding | WalletFinding;

export interface Report {
  createdAt: string;
  findings: Finding[];
  /** Set when the StalkChain key is rejected or out of credits: shown at the top. */
  blocking: string | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function usd(n: number | null): string {
  if (n === null) return 'n/a';
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(n < 10 ? 2 : 0)}`;
}

const pct = (n: number | null) => (n === null ? 'n/a' : `${Math.round(n * 10) / 10}%`);

function ageText(iso: string | null, now: number): { text: string; days: number | null } {
  if (!iso) return { text: 'unknown', days: null };
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return { text: 'unknown', days: null };
  const hours = (now - t) / 3_600_000;
  const days = hours / 24;
  if (hours < 1) return { text: `${Math.max(1, Math.round(hours * 60))} minutes`, days };
  if (hours < 48) return { text: `${Math.round(hours)} hours`, days };
  return { text: `${Math.round(days)} days`, days };
}

function describeError(e: unknown): string {
  if (e instanceof StalkChainError) return `${e.message}${e.nextSteps[0] ? ` (${e.nextSteps[0]})` : ''}`;
  return e instanceof Error ? e.message : String(e);
}

function isBlocking(e: unknown): boolean {
  return e instanceof StalkChainError && (e.status === 401 || e.status === 402 || e.code === 'unauthorized' || e.code === 'insufficient_credits');
}

interface Settled {
  value: ToolResult | null;
  error: unknown;
}

async function settle(p: Promise<ToolResult>): Promise<Settled> {
  try {
    return { value: await p, error: null };
  } catch (error) {
    return { value: null, error };
  }
}

/** Read the four token tools into signals. Exported for tests. */
export function tokenFinding(target: Target, r: { onchain?: Settled; quality?: Settled; liquidity?: Settled; deployer?: Settled }, now = Date.now()): TokenFinding {
  const f: TokenFinding = { kind: 'token', address: target.address, source: target.source, name: null, symbol: null, signals: [], facts: [], notes: [], errors: [] };
  const on = obj(r.onchain?.value?.data);
  const q = obj(r.quality?.value?.data);
  const liq = obj(r.liquidity?.value?.data);
  const dep = obj(r.deployer?.value?.data);
  for (const [label, s] of Object.entries(r)) if (s?.error) f.errors.push(`${label}: ${describeError(s.error)}`);
  for (const s of Object.values(r)) for (const n of s?.value?.notes ?? []) if (!f.notes.includes(n)) f.notes.push(n);

  f.name = str(on.name);
  f.symbol = str(on.symbol) ?? str(q.symbol) ?? str(liq.symbol);

  // Safety (stalkchain_token_onchain)
  const risk = obj(on.risk);
  if (risk.rugged === true) f.signals.push({ level: 'high', text: 'Flagged as rugged.' });
  if (on.freezeAuthorityActive === true || obj(q.audit).freezeAuthorityDisabled === false)
    f.signals.push({ level: 'high', text: 'Freeze authority is live: the issuer can freeze token accounts, so transfers and swaps can fail for reasons your code cannot fix.' });
  if (on.mintAuthorityActive === true || obj(q.audit).mintAuthorityDisabled === false)
    f.signals.push({ level: 'medium', text: 'Mint authority is live: supply can still be inflated.' });
  const top10 = num(obj(on.concentration).top10Percent) ?? num(obj(q.audit).topHoldersPercent);
  if (top10 !== null && top10 > 50) f.signals.push({ level: 'medium', text: `Top 10 holders own ${pct(top10)} of supply.` });
  for (const flag of Array.isArray(risk.flags) ? risk.flags : []) {
    const fl = obj(flag);
    const name = str(fl.name);
    if (name && /danger|high/i.test(String(fl.level ?? ''))) f.signals.push({ level: 'medium', text: `Risk: ${name}${str(fl.description) ? ` (${fl.description})` : ''}` });
  }

  // Quality (stalkchain_token_quality)
  if (q.found === false) f.signals.push({ level: 'info', text: 'Not indexed by the routing provider: no priced route.' });
  const organic24 = num(obj(q.organicVolumeShare)['24h']);
  if (organic24 !== null && organic24 < 25) f.signals.push({ level: 'medium', text: `Only ${pct(organic24)} of 24h volume looks organic: likely wash trading.` });
  const verified = q.verified ?? risk.verified;
  if (verified === true) f.signals.push({ level: 'ok', text: 'Verified token.' });

  // Liquidity (stalkchain_token_liquidity)
  const depth = Array.isArray(liq.depth) ? liq.depth.map(obj) : [];
  const d5 = depth.find((d) => num(d.withinPercent) === 5);
  const sells = Array.isArray(liq.sells) ? liq.sells.map(obj) : [];
  const sell1k = sells.find((s) => num(s.usd) === 1000);
  const liquidityUsd = num(on.liquidityUsd) ?? num(q.liquidityUsd) ?? num(liq.poolSizeTotalUsd);
  if (liq.quoted === false) f.signals.push({ level: 'high', text: 'No executable sell route right now: swaps into or out of this token will fail.' });
  else if (d5 && d5.sellBound === 'below') f.signals.push({ level: 'high', text: 'Selling even $1K moves the price more than 5%: expect slippage errors on any real size.' });
  else if (liquidityUsd !== null && liquidityUsd < 5_000) f.signals.push({ level: 'high', text: `Only ${usd(liquidityUsd)} of liquidity: illiquid.` });

  // Deployer (stalkchain_token_deployer)
  const dumped = num(dep.dumpedWithin10sPct);
  if (dumped !== null && dumped >= 50) f.signals.push({ level: 'high', text: `Deployer sold everything within 10 seconds on ${pct(dumped)} of its recent launches.` });
  const dead = num(dep.deadRatePct);
  const launched = num(dep.tokensLaunched);
  if (dead !== null && launched !== null && launched >= 3 && dead >= 80) f.signals.push({ level: 'medium', text: `${pct(dead)} of the deployer's ${launched} tokens are now under $5K market cap.` });

  // Facts table
  const created = ageText(str(on.createdAt), now);
  const holders = num(on.holdersTotal) ?? num(q.holders);
  const facts: Array<[string, string | null]> = [
    ['Price', num(on.priceUsd) !== null ? `$${num(on.priceUsd)}` : null],
    ['Market cap', num(on.marketCapUsd) !== null ? usd(num(on.marketCapUsd)) : null],
    ['Liquidity', liquidityUsd !== null ? usd(liquidityUsd) : null],
    ['Sell depth within 5%', d5 ? (d5.sellBound === 'below' ? 'under $1K' : d5.sellBound === 'above' ? 'over $100K' : usd(num(d5.sellUsd))) : null],
    ['Price impact selling $1K', sell1k ? pct(num(sell1k.priceImpactPercent)) : null],
    ['Holders', holders !== null ? holders.toLocaleString('en-US') : null],
    ['Top 10 holders', top10 !== null ? pct(top10) : null],
    ['Token age', created.days !== null ? created.text : null],
    ['Risk score', num(risk.score) !== null ? String(num(risk.score)) : null],
    ['Organic volume (24h)', organic24 !== null ? pct(organic24) : null],
    ['Deployer', str(dep.deployer) ?? str(on.deployer) ?? str(q.developer)],
    ['Deployer launches', launched !== null ? `${launched} (${num(dep.graduated) ?? 0} graduated)` : null],
  ];
  f.facts = facts.filter((x): x is [string, string] => x[1] !== null);
  if (!f.signals.some((s) => s.level === 'high' || s.level === 'medium') && f.facts.length) f.signals.push({ level: 'ok', text: 'No red flags in safety, quality or liquidity.' });
  return f;
}

/** Read one row of stalkchain_wallet_funding. Exported for tests. */
export function walletFinding(target: Target, row: Obj | null, error: unknown, notes: string[], now = Date.now()): WalletFinding {
  const f: WalletFinding = { kind: 'wallet', address: target.address, source: target.source, signals: [], facts: [], notes, errors: [] };
  if (error) f.errors.push(`funding: ${describeError(error)}`);
  if (!row) return f;
  const age = ageText(str(row.firstSeen), now);
  if (row.reached === false) f.signals.push({ level: 'ok', text: 'Long history: older than the transactions read, not a fresh wallet.' });
  else if (age.days !== null && age.days < 1) f.signals.push({ level: 'high', text: `Fresh wallet: first seen ${age.text} ago.` });
  else if (age.days !== null && age.days < 7) f.signals.push({ level: 'medium', text: `Young wallet: first seen ${age.text} ago.` });
  else if (age.days !== null) f.signals.push({ level: 'ok', text: `Established wallet: first seen ${age.text} ago.` });
  const kind = str(row.funderKind);
  if (kind === 'hop') f.signals.push({ level: 'medium', text: 'Funded through a single-use hop wallet, a common way to hide where funds came from.' });
  if (kind === 'exchange') f.signals.push({ level: 'info', text: 'Funded from an exchange hot wallet.' });
  const facts: Array<[string, string | null]> = [
    ['First seen', str(row.firstSeen)],
    ['Wallet age', age.days !== null ? age.text : null],
    ['Funded by', str(row.fundedBy) ? `${row.fundedBy}${kind ? ` (${kind})` : ''}` : null],
    ['First funding', num(row.fundedSol) !== null ? `${num(row.fundedSol)} SOL` : null],
    ['Hop paid by', str(row.root)],
  ];
  f.facts = facts.filter((x): x is [string, string] => x[1] !== null);
  return f;
}

/**
 * Run the checks. Tokens: on-chain safety, quality and liquidity in parallel (plus deployer history when on).
 * Unknown-role addresses: quality first; an address the router does not know as a token is checked as a wallet.
 */
export async function enrich(targets: Target[], call: CallTool, options: EnrichOptions, now = Date.now()): Promise<Report> {
  const report: Report = { createdAt: new Date(now).toISOString(), findings: [], blocking: null };
  const tokens: Target[] = targets.filter((t) => t.role === 'token');
  const wallets: Target[] = options.wallets ? targets.filter((t) => t.role === 'wallet') : [];
  const prefetchedQuality = new Map<string, Settled>();

  for (const t of targets.filter((x) => x.role === 'unknown')) {
    const s = await settle(call('stalkchain_token_quality', { token: t.address }));
    if (s.error && isBlocking(s.error)) {
      report.blocking = describeError(s.error);
      return report;
    }
    if (s.value && obj(s.value.data).found === false) {
      if (options.wallets) wallets.push({ ...t, role: 'wallet' });
    } else {
      tokens.push({ ...t, role: 'token' });
      prefetchedQuality.set(t.address, s);
    }
  }

  const tokenJobs = tokens.map(async (t) => {
    const args = { token: t.address };
    const [onchain, quality, liquidity, deployer] = await Promise.all([
      settle(call('stalkchain_token_onchain', args)),
      prefetchedQuality.get(t.address) ?? settle(call('stalkchain_token_quality', args)),
      settle(call('stalkchain_token_liquidity', args)),
      options.deployer ? settle(call('stalkchain_token_deployer', args)) : Promise.resolve(undefined),
    ]);
    const results = { onchain, quality, liquidity, ...(deployer ? { deployer } : {}) };
    for (const s of Object.values(results)) if (s.error && isBlocking(s.error)) report.blocking = describeError(s.error);
    return tokenFinding(t, results, now);
  });

  const walletJob = (async (): Promise<WalletFinding[]> => {
    if (!wallets.length) return [];
    const s = await settle(call('stalkchain_wallet_funding', { wallets: wallets.map((w) => w.address) }));
    if (s.error && isBlocking(s.error)) report.blocking = describeError(s.error);
    const rows = Array.isArray(obj(s.value?.data).wallets) ? (obj(s.value?.data).wallets as unknown[]).map(obj) : [];
    return wallets.map((w) => walletFinding(w, rows.find((r) => r.wallet === w.address) ?? null, s.error, s.value?.notes ?? [], now));
  })();

  const [tokenFindings, walletFindings] = await Promise.all([Promise.all(tokenJobs), walletJob]);
  report.findings = [...tokenFindings, ...walletFindings];
  return report;
}
