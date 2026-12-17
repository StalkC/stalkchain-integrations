import { describe, expect, it, vi } from "vitest";

import { normalizeToken, normalizeTrader, parseCardRef, shortcode } from "../src/cards.js";
import { escapeHtml, formatPct, formatUsd, renderCard, renderFallback } from "../src/render.js";
import { callTool, StalkChainApiError } from "../src/stalkchain.js";
import { findShortcodes } from "../snippets/stalkchain-cards.js";
import { ONCHAIN, KOL, MINT, TRADER_REPORT } from "./fixtures.js";

describe("parseCardRef", () => {
	it("accepts Solana mints and trader handles", () => {
		expect(parseCardRef("token", ` ${MINT} `)).toEqual({ kind: "token", id: MINT });
		expect(parseCardRef("trader", "@Sample_Trader")).toEqual({ kind: "trader", id: "sample_trader" });
	});

	it("rejects anything else", () => {
		expect(parseCardRef("token", "0xabc")).toBeNull();
		expect(parseCardRef("token", "<script>")).toBeNull();
		expect(parseCardRef("trader", "a b")).toBeNull();
		expect(parseCardRef("wallet", MINT)).toBeNull();
		expect(parseCardRef("token", 42)).toBeNull();
	});

	it("builds the shortcode editors paste", () => {
		expect(shortcode({ kind: "token", id: MINT })).toBe(`[stalkchain token="${MINT}"]`);
	});
});

describe("normalizeToken", () => {
	it("maps on-chain and tracked-holder data", () => {
		const card = normalizeToken(MINT, ONCHAIN, KOL);
		expect(card).toMatchObject({
			symbol: "BONK",
			priceUsd: 0.00002345,
			change24hPct: -4.2,
			holders: 912345,
			trackedHolders: 37,
			trackedValueUsd: 125000,
			imageUrl: "https://example.com/bonk.png",
		});
		expect(card.safety.level).toBe("good");
		expect(card.safety.flags).toContain("Mint renounced");
	});

	it("flags risky tokens and survives missing tracked-holder data", () => {
		const card = normalizeToken(
			MINT,
			{ ...ONCHAIN, mintAuthorityActive: true, freezeAuthorityActive: true, risk: { score: 8, rugged: false } },
			null,
		);
		expect(card.safety).toMatchObject({ level: "bad", label: "High risk", riskScore: 8 });
		expect(card.trackedHolders).toBeNull();
	});

	it("marks rugged tokens and drops non-https images", () => {
		const card = normalizeToken(MINT, { ...ONCHAIN, imageUrl: "javascript:alert(1)", risk: { rugged: true } }, KOL);
		expect(card.safety.label).toBe("Rugged");
		expect(card.imageUrl).toBeNull();
	});
});

describe("normalizeTrader", () => {
	it("maps the trader report", () => {
		expect(normalizeTrader("sample_trader", TRADER_REPORT)).toMatchObject({
			handle: "sample_trader",
			displayName: "Sample Trader",
			verified: true,
			pnlUsd: 1520000,
			winRatePct: 61.5,
			closedSampled: 100,
			followers: 4200,
			portfolioValueUsd: 830000,
			topHoldings: ["WIF", "BONK", "POPCAT"],
		});
	});

	it("falls back to per-window pnl and empty data", () => {
		expect(normalizeTrader("x", { identity: { pnl: { all: 5 } } }).pnlUsd).toBe(5);
		expect(normalizeTrader("x", undefined)).toMatchObject({ handle: "x", pnlUsd: null, topHoldings: [] });
	});
});

describe("render", () => {
	it("formats prices and percentages", () => {
		expect(formatUsd(0.00002345)).toBe("$0.00002345");
		expect(formatUsd(1_250_000)).toBe("$1.25M");
		expect(formatUsd(-2500)).toBe("-$2.50K");
		expect(formatUsd(null)).toBe("—");
		expect(formatPct(3.21, true)).toBe("+3.2%");
	});

	it("escapes every upstream string", () => {
		const card = normalizeToken(MINT, { ...ONCHAIN, symbol: `<img src=x onerror=alert(1)>`, name: `"'&` }, KOL);
		const html = renderCard(card, Date.UTC(2026, 11, 17, 12, 0), false);
		expect(html).not.toContain("<img src=x");
		expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
		expect(html).toContain("&quot;&#39;&amp;");
		expect(escapeHtml(`<a href="x">`)).toBe("&lt;a href=&quot;x&quot;&gt;");
	});

	it("shows the token card values and a cached marker when stale", () => {
		const html = renderCard(normalizeToken(MINT, ONCHAIN, KOL), Date.UTC(2026, 11, 17, 12, 0), true);
		expect(html).toContain("$BONK");
		expect(html).toContain("-4.2%");
		expect(html).toContain("912,345");
		expect(html).toContain("37 · $125K");
		expect(html).toContain("2026-12-17 12:00 UTC (cached)");
	});

	it("renders a fallback without internals", () => {
		const html = renderFallback({ kind: "trader", id: "sample_trader" });
		expect(html).toContain("@sample_trader");
		expect(html).toContain("Live data is unavailable");
	});
});

describe("callTool", () => {
	it("posts args with the site owner's key and a credit cap", async () => {
		const fetch = vi.fn(async () => Response.json({ data: { ok: 1 }, credits: { remaining: 9 }, meta: {} }));
		await expect(callTool(fetch, "sc_test", "stalkchain_token_onchain", { token: MINT }, { maxCredits: 500 })).resolves.toEqual({ ok: 1 });
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe("https://data.stalkchain.com/api/v1/tools/stalkchain_token_onchain");
		expect(init.method).toBe("POST");
		expect(init.headers).toMatchObject({ Authorization: "Bearer sc_test", "X-Max-Credits": "500" });
		expect(JSON.parse(String(init.body))).toEqual({ token: MINT });
	});

	it("surfaces the API error envelope", async () => {
		const fetch = vi.fn(async () =>
			Response.json({ error: { code: "invalid_api_key", message: "Bad key", retryable: false } }, { status: 401 }),
		);
		const error = await callTool(fetch, "sc_bad", "stalkchain_token_onchain", {}, { maxCredits: 1 }).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(StalkChainApiError);
		expect(error).toMatchObject({ status: 401, code: "invalid_api_key", retryable: false });
	});

	it("never calls trading or unknown tools", async () => {
		const fetch = vi.fn();
		await expect(callTool(fetch, "k", "agent_buy", {}, { maxCredits: 1 })).rejects.toThrow("Invalid tool name");
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("site snippet shortcode parser", () => {
	it("finds straight- and curly-quoted shortcodes", () => {
		const text = `Look: [stalkchain token="${MINT}"] and [stalkchain trader=“@sample_trader”] done`;
		expect(findShortcodes(text).map(({ kind, id }) => ({ kind, id }))).toEqual([
			{ kind: "token", id: MINT },
			{ kind: "trader", id: "sample_trader" },
		]);
	});

	it("ignores malformed shortcodes", () => {
		expect(findShortcodes('[stalkchain wallet="x"] [stalkchain token="<b>"]')).toEqual([]);
	});

	it("matches what the admin page tells editors to paste", () => {
		const [found] = findShortcodes(shortcode({ kind: "token", id: MINT }));
		expect(found).toMatchObject({ kind: "token", id: MINT });
	});
});
