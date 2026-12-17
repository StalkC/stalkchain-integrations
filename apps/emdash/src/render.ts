/**
 * Card HTML for the public site. Every value is escaped and the markup carries its own scoped
 * styles, so a theme can drop it in with `set:html` / `innerHTML` without extra CSS.
 */

import type { Card, CardRef, TokenCard, TraderCard } from "./cards.js";

export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export function formatUsd(n: number | null): string {
	if (n === null) return "—";
	const abs = Math.abs(n);
	const sign = n < 0 ? "-" : "";
	if (abs >= 1e9) return `${sign}$${trim(abs / 1e9)}B`;
	if (abs >= 1e6) return `${sign}$${trim(abs / 1e6)}M`;
	if (abs >= 1e3) return `${sign}$${trim(abs / 1e3)}K`;
	if (abs >= 1) return `${sign}$${abs.toFixed(2)}`;
	if (abs === 0) return "$0";
	// Sub-cent meme prices: keep 4 significant digits instead of rounding to $0.00.
	return `${sign}$${abs.toPrecision(4)}`;
}

export function formatPct(n: number | null, signed = false): string {
	if (n === null) return "—";
	const v = Math.round(n * 10) / 10;
	return `${signed && v > 0 ? "+" : ""}${v}%`;
}

export function formatCount(n: number | null): string {
	return n === null ? "—" : Math.round(n).toLocaleString("en-US");
}

const STYLE =
	"<style>.sc-card{font:14px/1.4 system-ui,-apple-system,sans-serif;border:1px solid #e3e3e8;border-radius:12px;padding:14px 16px;max-width:420px;background:#fff;color:#111}" +
	".sc-card *{box-sizing:border-box}.sc-head{display:flex;align-items:center;gap:10px;margin-bottom:10px}.sc-head img{width:36px;height:36px;border-radius:50%}" +
	".sc-title{font-weight:600}.sc-sub{color:#666;font-size:12px}.sc-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px 16px}" +
	".sc-k{color:#666;font-size:12px}.sc-v{font-weight:600}.sc-up{color:#0a7a3d}.sc-down{color:#c0262d}" +
	".sc-badge{display:inline-block;border-radius:999px;padding:2px 8px;font-size:12px;font-weight:600;margin-top:10px}" +
	".sc-good{background:#e6f6ec;color:#0a7a3d}.sc-warn{background:#fff4dc;color:#8a5a00}.sc-bad{background:#fde8e8;color:#c0262d}.sc-unknown{background:#eee;color:#555}" +
	".sc-foot{margin-top:10px;font-size:11px;color:#888}.sc-foot a{color:inherit}</style>";

const FOOT_LINK = '<a href="https://stalkchain.com" rel="noopener" target="_blank">StalkChain</a>';

export function renderCard(card: Card, fetchedAt: number, stale: boolean): string {
	const updated = new Date(fetchedAt).toISOString().replace("T", " ").slice(0, 16);
	const foot = `<div class="sc-foot">Data: ${FOOT_LINK} · updated ${escapeHtml(updated)} UTC${stale ? " (cached)" : ""}</div>`;
	const body = card.kind === "token" ? tokenBody(card) : traderBody(card);
	return `<div class="sc-card" data-stalkchain-card="${escapeHtml(card.kind)}">${STYLE}${body}${foot}</div>`;
}

/** Shown when no data could be loaded and nothing is cached. Never contains error internals. */
export function renderFallback(ref: CardRef): string {
	const label = ref.kind === "token" ? `Token ${shortAddress(ref.id)}` : `@${ref.id}`;
	return (
		`<div class="sc-card" data-stalkchain-card="unavailable">${STYLE}` +
		`<div class="sc-title">${escapeHtml(label)}</div>` +
		`<div class="sc-sub">Live data is unavailable right now.</div>` +
		`<div class="sc-foot">Data: ${FOOT_LINK}</div></div>`
	);
}

function tokenBody(t: TokenCard): string {
	const title = t.symbol ? `$${t.symbol}` : shortAddress(t.id);
	const img = t.imageUrl ? `<img src="${escapeHtml(t.imageUrl)}" alt="" loading="lazy">` : "";
	const changeClass = t.change24hPct === null ? "" : t.change24hPct >= 0 ? " sc-up" : " sc-down";
	const safetyTitle = t.safety.flags.length ? ` title="${escapeHtml(t.safety.flags.join(" · "))}"` : "";
	const risk = t.safety.riskScore !== null ? ` · risk ${escapeHtml(String(t.safety.riskScore))}/10` : "";
	return (
		`<div class="sc-head">${img}<div><div class="sc-title">${escapeHtml(title)}</div>` +
		`<div class="sc-sub">${escapeHtml(t.name ?? "Solana token")} · ${escapeHtml(shortAddress(t.id))}</div></div></div>` +
		`<div class="sc-grid">` +
		cell("Price", formatUsd(t.priceUsd)) +
		cell("24h", formatPct(t.change24hPct, true), changeClass) +
		cell("Market cap", formatUsd(t.marketCapUsd)) +
		cell("Holders", formatCount(t.holders)) +
		cell(
			"Tracked traders holding",
			t.trackedHolders === null
				? "—"
				: `${formatCount(t.trackedHolders)}${t.trackedValueUsd !== null ? ` · ${formatUsd(t.trackedValueUsd)}` : ""}`,
		) +
		`</div><span class="sc-badge sc-${t.safety.level}"${safetyTitle}>${escapeHtml(t.safety.label)}${risk}</span>`
	);
}

function traderBody(t: TraderCard): string {
	const name = t.displayName ?? `@${t.handle}`;
	const pnlClass = t.pnlUsd === null ? "" : t.pnlUsd >= 0 ? " sc-up" : " sc-down";
	const win =
		t.winRatePct === null
			? "—"
			: `${formatPct(t.winRatePct)}${t.closedSampled !== null ? ` of ${formatCount(t.closedSampled)}` : ""}`;
	return (
		`<div class="sc-head"><div><div class="sc-title">${escapeHtml(name)}${t.verified ? " ✓" : ""}</div>` +
		`<div class="sc-sub">@${escapeHtml(t.handle)} · tracked trader</div></div></div>` +
		`<div class="sc-grid">` +
		cell("PnL (all time)", formatUsd(t.pnlUsd), pnlClass) +
		cell("Win rate", win) +
		cell("Portfolio", formatUsd(t.portfolioValueUsd)) +
		cell("Followers", formatCount(t.followers)) +
		cell("Top holdings", t.topHoldings.length ? t.topHoldings.map((s) => `$${s}`).join(", ") : "—") +
		`</div>`
	);
}

function cell(label: string, value: string, extraClass = ""): string {
	return `<div><div class="sc-k">${escapeHtml(label)}</div><div class="sc-v${extraClass}">${escapeHtml(value)}</div></div>`;
}

function shortAddress(a: string): string {
	return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

function trim(n: number): string {
	return n >= 100 ? n.toFixed(0) : n.toFixed(n >= 10 ? 1 : 2);
}
