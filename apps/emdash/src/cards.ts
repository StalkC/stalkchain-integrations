/**
 * Card identity, StalkChain fetches and normalisation into the small shape the card renders.
 *
 * Token card = stalkchain_token_onchain (price, 24h change, holders, safety; 250 credits)
 *            + stalkchain_fomo_kol_holders without stats (tracked-trader holders; 250 credits).
 * Trader card = stalkchain_fomo_trader_report (identity, PnL, win rate, portfolio; ~1,000 credits).
 */

import { callTool, isRecord, type Fetch } from "./stalkchain.js";

export type CardKind = "token" | "trader";

export interface CardRef {
	kind: CardKind;
	/** Solana mint for tokens, lower-cased handle for traders. */
	id: string;
}

export type SafetyLevel = "good" | "warn" | "bad" | "unknown";

export interface TokenCard {
	kind: "token";
	id: string;
	name: string | null;
	symbol: string | null;
	imageUrl: string | null;
	priceUsd: number | null;
	change24hPct: number | null;
	marketCapUsd: number | null;
	holders: number | null;
	safety: { level: SafetyLevel; label: string; riskScore: number | null; flags: string[] };
	trackedHolders: number | null;
	trackedValueUsd: number | null;
}

export interface TraderCard {
	kind: "trader";
	id: string;
	handle: string;
	displayName: string | null;
	verified: boolean;
	pnlUsd: number | null;
	winRatePct: number | null;
	closedSampled: number | null;
	followers: number | null;
	portfolioValueUsd: number | null;
	topHoldings: string[];
}

export type Card = TokenCard | TraderCard;

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const HANDLE = /^[A-Za-z0-9_.-]{1,40}$/;

/** Validate untrusted input (query string, admin form) into a card reference, or null. */
export function parseCardRef(kind: unknown, id: unknown): CardRef | null {
	if (typeof id !== "string") return null;
	const value = id.trim().replace(/^@/, "");
	if (kind === "token") return MINT.test(value) ? { kind, id: value } : null;
	if (kind === "trader") return HANDLE.test(value) ? { kind, id: value.toLowerCase() } : null;
	return null;
}

export function cardKey(ref: CardRef): string {
	return `${ref.kind}:${ref.id}`;
}

/** The shortcode editors paste into a post; the site snippet replaces it with the live card. */
export function shortcode(ref: CardRef): string {
	return `[stalkchain ${ref.kind}="${ref.id}"]`;
}

export async function fetchCard(fetch: Fetch, apiKey: string, ref: CardRef): Promise<Card> {
	if (ref.kind === "token") {
		// Safety + price is the card; tracked holders are a bonus row that may fail on its own.
		const [onchain, kol] = await Promise.allSettled([
			callTool(fetch, apiKey, "stalkchain_token_onchain", { token: ref.id }, { maxCredits: 500 }),
			callTool(
				fetch,
				apiKey,
				"stalkchain_fomo_kol_holders",
				{ address: ref.id, chain: "solana", includeStats: false, limit: 3 },
				{ maxCredits: 500 },
			),
		]);
		if (onchain.status === "rejected") throw onchain.reason;
		return normalizeToken(ref.id, onchain.value, kol.status === "fulfilled" ? kol.value : null);
	}
	const report = await callTool(
		fetch,
		apiKey,
		"stalkchain_fomo_trader_report",
		{ trader: ref.id },
		{ maxCredits: 1500 },
	);
	return normalizeTrader(ref.id, report);
}

export function normalizeToken(id: string, onchain: unknown, kol: unknown): TokenCard {
	const o = isRecord(onchain) ? onchain : {};
	const k = isRecord(kol) ? kol : {};
	const change = isRecord(o.priceChangePercent) ? num(o.priceChangePercent["24h"]) : null;
	return {
		kind: "token",
		id,
		name: str(o.name),
		symbol: str(o.symbol),
		imageUrl: httpsUrl(o.imageUrl),
		priceUsd: num(o.priceUsd) ?? num(k.priceUsd),
		change24hPct: change,
		marketCapUsd: num(o.marketCapUsd) ?? num(o.fdvUsd),
		holders: num(o.holdersTotal),
		safety: safety(o),
		trackedHolders: num(k.trackedHolderCount),
		trackedValueUsd: num(k.trackedValueUsd),
	};
}

export function normalizeTrader(id: string, report: unknown): TraderCard {
	const r = isRecord(report) ? report : {};
	const identity = isRecord(r.identity) ? r.identity : {};
	const portfolio = isRecord(r.portfolio) ? r.portfolio : {};
	const closed = isRecord(r.closedPositions) ? r.closedPositions : {};
	const pnl = identity.pnl;
	const holdings = Array.isArray(portfolio.topHoldings) ? portfolio.topHoldings : [];
	return {
		kind: "trader",
		id,
		handle: str(identity.handle) ?? id,
		displayName: str(identity.displayName),
		verified: identity.verified === true,
		// pnlUsd is all-time; some profiles only carry per-window pnl, where "all" is the same figure.
		pnlUsd: num(identity.pnlUsd) ?? (isRecord(pnl) ? num(pnl.all) : num(pnl)),
		winRatePct: num(closed.winRatePct),
		closedSampled: num(closed.closedSampled),
		followers: num(identity.followers),
		portfolioValueUsd: num(portfolio.totalValueUsd),
		topHoldings: holdings
			.map((h) => (isRecord(h) ? str(h.symbol) : null))
			.filter((s): s is string => s !== null)
			.slice(0, 3),
	};
}

/** Same rules as the StalkChain token view: authorities, LP burn, launch share, rug flag. */
function safety(o: Record<string, unknown>): TokenCard["safety"] {
	const risk = isRecord(o.risk) ? o.risk : {};
	const launch = isRecord(o.launch) ? o.launch : {};
	const riskScore = num(risk.score);
	if (o.mintAuthorityActive === undefined && o.freezeAuthorityActive === undefined && riskScore === null) {
		return { level: "unknown", label: "Safety data unavailable", riskScore: null, flags: [] };
	}
	const flags: Array<[string, "good" | "warn" | "bad"]> = [];
	flags.push(o.mintAuthorityActive === true ? ["Mint authority on", "bad"] : ["Mint renounced", "good"]);
	flags.push(o.freezeAuthorityActive === true ? ["Freeze authority on", "bad"] : ["No freeze", "good"]);
	const lp = num(o.lpBurnedPercent);
	if (lp !== null) flags.push([`LP ${Math.round(lp)}% burned`, lp >= 90 ? "good" : lp >= 50 ? "warn" : "bad"]);
	const snipers = num(launch.sniperPercent) ?? (isRecord(launch.snipers) ? num(launch.snipers.boughtPercent) : null);
	if (snipers !== null && snipers > 0) flags.push([`Snipers ${round1(snipers)}%`, snipers > 10 ? "bad" : "warn"]);
	const insiders = num(launch.insiderPercent);
	if (insiders !== null && insiders > 0) flags.push([`Insiders ${round1(insiders)}%`, insiders > 10 ? "bad" : "warn"]);
	const bad = flags.filter((f) => f[1] === "bad").length;
	const warn = flags.filter((f) => f[1] === "warn").length;
	const rugged = risk.rugged === true;
	const level: SafetyLevel = rugged || bad >= 2 ? "bad" : bad || warn >= 2 ? "warn" : "good";
	const label = rugged
		? "Rugged"
		: level === "bad"
			? "High risk"
			: level === "warn"
				? "Caution"
				: "No major red flags";
	return { level, label, riskScore, flags: flags.map((f) => f[0]) };
}

function num(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : null;
}

function httpsUrl(value: unknown): string | null {
	if (typeof value !== "string") return null;
	try {
		const url = new URL(value);
		return url.protocol === "https:" ? url.href : null;
	} catch {
		return null;
	}
}

function round1(n: number): number {
	return Math.round(n * 10) / 10;
}
