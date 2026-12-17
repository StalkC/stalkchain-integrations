/**
 * Runs the built plugin through EmDash's production sandbox runner, route dispatcher and Block Kit
 * validator (@emdash-cms/plugin-test). Every StalkChain response is queued with host.http.respond(),
 * so no test touches the network or spends credits.
 */
import { afterEach, describe, expect, it } from "vitest";

import { createPluginRuntimeTestHost } from "@emdash-cms/plugin-test";

import { KOL, MINT, ONCHAIN, TOOL_URL, TRADER_REPORT, toolResult } from "./fixtures.js";

type Host = Awaited<ReturnType<typeof createPluginRuntimeTestHost>>;
let host: Host | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

const TOKEN_KEY = `token:${MINT}`;

async function start(options: { apiKey?: string } = {}): Promise<Host> {
	host = await createPluginRuntimeTestHost();
	if (options.apiKey) await host.fixtures.plugin.setting("apiKey", options.apiKey);
	return host;
}

async function queueToken(h: Host) {
	await h.http.respond(TOOL_URL("stalkchain_token_onchain"), toolResult("stalkchain_token_onchain", ONCHAIN));
	await h.http.respond(TOOL_URL("stalkchain_fomo_kol_holders"), toolResult("stalkchain_fomo_kol_holders", KOL));
}

async function getCard(h: Host, kind: string, id: string) {
	const response = await h.actions.routes.request("card", {
		method: "GET",
		url: `https://plugin.test/_emdash/api/plugins/stalkchain-token-card/card?kind=${kind}&id=${encodeURIComponent(id)}`,
	});
	expect(response.status).toBe(200);
	const body = (await response.json()) as { data: Record<string, unknown> };
	return { body: body.data, cacheControl: response.headers.get("cache-control") };
}

function texts(blocks: unknown): string {
	return JSON.stringify(blocks);
}

describe("manifest", () => {
	it("asks only for network access to data.stalkchain.com", async () => {
		const h = await start();
		expect(h.manifest.capabilities).toEqual(["network:request"]);
		expect(h.manifest.allowedHosts).toEqual(["data.stalkchain.com"]);
		const routes = h.manifest.routes.map((r) => (typeof r === "string" ? { name: r } : r));
		expect(routes).toContainEqual(expect.objectContaining({ name: "card", public: true, methods: ["GET"] }));
		expect(routes).toContainEqual(expect.objectContaining({ name: "admin", permission: "content:edit_any" }));
	});
});

describe("admin page", () => {
	it("asks for the API key before anything else", async () => {
		const h = await start();
		const page = await h.admin.loadPage("/cards");
		expect(texts(page.blocks)).toContain("Add your StalkChain API key");
		const result = await h.admin.submit("/cards", "add_card", { kind: "token", id: MINT }, { blockId: "add" });
		expect(result.toast).toMatchObject({ type: "error" });
		expect(h.http.requests()).toHaveLength(0);
		expect(await h.inspect.storage.list("cards")).toHaveLength(0);
	});

	it("rejects malformed ids without calling StalkChain", async () => {
		const h = await start({ apiKey: "sc_test" });
		const result = await h.admin.submit("/cards", "add_card", { kind: "token", id: "not a mint" }, { blockId: "add" });
		expect(result.toast).toMatchObject({ type: "error" });
		expect(h.http.requests()).toHaveLength(0);
	});

	it("previews and registers a token card with the owner's key", async () => {
		const h = await start({ apiKey: "sc_test" });
		await queueToken(h);
		const result = await h.admin.submit("/cards", "add_card", { kind: "token", id: MINT }, { blockId: "add" });

		expect(result.toast).toMatchObject({ type: "success" });
		const blocks = texts(result.blocks);
		expect(blocks).toContain("Preview: $BONK");
		expect(blocks).toContain(`[stalkchain token=\\"${MINT}\\"]`);
		expect(blocks).toContain("No major red flags");

		const requests = h.http.requests();
		expect(requests.map((r) => r.url).sort()).toEqual([
			TOOL_URL("stalkchain_fomo_kol_holders"),
			TOOL_URL("stalkchain_token_onchain"),
		]);
		for (const r of requests) {
			expect(new URL(r.url).host).toBe("data.stalkchain.com");
			expect(r.headers.authorization).toBe("Bearer sc_test");
			expect(Number(r.headers["x-max-credits"])).toBeLessThanOrEqual(500);
		}
		expect(await h.inspect.storage.get("cards", TOKEN_KEY)).toMatchObject({ kind: "token", id: MINT, label: "$BONK" });
	});

	it("shows an error and registers nothing when the key is rejected", async () => {
		const h = await start({ apiKey: "sc_bad" });
		const unauthorized = () =>
			Response.json({ error: { code: "invalid_api_key", message: "Invalid key", retryable: false } }, { status: 401 });
		await h.http.respond(TOOL_URL("stalkchain_token_onchain"), unauthorized());
		await h.http.respond(TOOL_URL("stalkchain_fomo_kol_holders"), unauthorized());
		const result = await h.admin.submit("/cards", "add_card", { kind: "token", id: MINT }, { blockId: "add" });
		expect(result.toast).toMatchObject({ type: "error", message: expect.stringContaining("API key") });
		expect(await h.inspect.storage.list("cards")).toHaveLength(0);
	});

	it("lists, refreshes and removes cards from the table menu", async () => {
		const h = await start({ apiKey: "sc_test" });
		await queueToken(h);
		await h.admin.submit("/cards", "add_card", { kind: "token", id: MINT }, { blockId: "add" });

		const page = await h.admin.loadPage("/cards");
		expect(texts(page.blocks)).toContain("$BONK");

		await queueToken(h);
		const refreshed = await h.admin.act("/cards", "card_menu", { value: `refresh:${TOKEN_KEY}` });
		expect(texts(refreshed.blocks)).toContain("Preview: $BONK");
		expect(h.http.requests()).toHaveLength(4);

		const removed = await h.admin.act("/cards", "card_menu", { value: `remove:${TOKEN_KEY}` });
		expect(removed.toast).toMatchObject({ type: "success" });
		expect(await h.inspect.storage.list("cards")).toHaveLength(0);
		expect(await h.inspect.kv.get(`cache:${TOKEN_KEY}`)).toBeNull();
	});

	it("adds a trader card", async () => {
		const h = await start({ apiKey: "sc_test" });
		await h.http.respond(
			TOOL_URL("stalkchain_fomo_trader_report"),
			toolResult("stalkchain_fomo_trader_report", TRADER_REPORT),
		);
		const result = await h.admin.submit("/cards", "add_card", { kind: "trader", id: "@Sample_Trader" }, { blockId: "add" });
		expect(result.toast).toMatchObject({ type: "success" });
		expect(texts(result.blocks)).toContain("Preview: @sample_trader");
		const [request] = h.http.requests();
		expect(JSON.parse(new TextDecoder().decode(request!.body))).toEqual({ trader: "sample_trader" });
	});

	it("renders the dashboard widget", async () => {
		const h = await start({ apiKey: "sc_test" });
		const widget = await h.admin.loadWidget("status");
		expect(texts(widget.blocks)).toContain("Connected");
	});
});

describe("public card route", () => {
	it("refuses cards nobody registered, without spending credits", async () => {
		const h = await start({ apiKey: "sc_test" });
		const { body } = await getCard(h, "token", MINT);
		expect(body).toMatchObject({ ok: false, error: "NOT_REGISTERED" });
		expect(String(body.html)).toContain("Live data is unavailable");
		expect(h.http.requests()).toHaveLength(0);
	});

	it("rejects invalid input", async () => {
		const h = await start({ apiKey: "sc_test" });
		const { body } = await getCard(h, "token", "<script>");
		expect(body).toMatchObject({ ok: false, error: "INVALID_INPUT" });
	});

	it("serves a registered card and then serves it from cache", async () => {
		const h = await start({ apiKey: "sc_test" });
		await h.fixtures.plugin.storage("cards", TOKEN_KEY, { kind: "token", id: MINT, label: "$BONK", addedAt: "2026-12-17T00:00:00Z" });
		await queueToken(h);

		const first = await getCard(h, "token", MINT);
		expect(first.body).toMatchObject({ ok: true, kind: "token", stale: false, card: { symbol: "BONK", trackedHolders: 37 } });
		expect(String(first.body.html)).toContain("$BONK");
		expect(first.cacheControl).toContain("max-age=60");
		expect(h.http.requests()).toHaveLength(2);

		const second = await getCard(h, "token", MINT);
		expect(second.body).toMatchObject({ ok: true, stale: false });
		expect(h.http.requests()).toHaveLength(2);
	});

	it("serves the last good card when StalkChain fails", async () => {
		const h = await start({ apiKey: "sc_test" });
		await h.fixtures.plugin.storage("cards", TOKEN_KEY, { kind: "token", id: MINT, label: "$BONK", addedAt: "2026-12-17T00:00:00Z" });
		const old = Date.now() - 60 * 60_000;
		await h.fixtures.plugin.kv(`cache:${TOKEN_KEY}`, {
			card: { kind: "token", id: MINT, name: "Bonk", symbol: "BONK", imageUrl: null, priceUsd: 0.00002, change24hPct: 1, marketCapUsd: null, holders: 900000, safety: { level: "good", label: "No major red flags", riskScore: 1, flags: [] }, trackedHolders: 30, trackedValueUsd: 100000 },
			fetchedAt: old,
		});
		const down = () => Response.json({ error: { code: "upstream_unavailable", message: "down", retryable: true } }, { status: 503 });
		await h.http.respond(TOOL_URL("stalkchain_token_onchain"), down());
		await h.http.respond(TOOL_URL("stalkchain_fomo_kol_holders"), down());

		const { body } = await getCard(h, "token", MINT);
		expect(body).toMatchObject({ ok: true, stale: true, card: { holders: 900000 } });
		expect(String(body.html)).toContain("(cached)");
		expect(await h.inspect.kv.get(`lock:${TOKEN_KEY}`)).toBeNull();
	});

	it("falls back gracefully with no cache and no data", async () => {
		const h = await start({ apiKey: "sc_test" });
		await h.fixtures.plugin.storage("cards", TOKEN_KEY, { kind: "token", id: MINT, label: "$BONK", addedAt: "2026-12-17T00:00:00Z" });
		await h.http.respond(TOOL_URL("stalkchain_token_onchain"), new Response("<html>Bad gateway</html>", { status: 502 }));
		await h.http.respond(TOOL_URL("stalkchain_fomo_kol_holders"), toolResult("stalkchain_fomo_kol_holders", KOL));

		const { body } = await getCard(h, "token", MINT);
		expect(body).toMatchObject({ ok: false, error: "http_502" });
		expect(String(body.html)).toContain("Live data is unavailable");
		expect(String(body.html)).not.toContain("Bad gateway");
	});

	it("reports a missing key when nothing is cached", async () => {
		const h = await start();
		await h.fixtures.plugin.storage("cards", TOKEN_KEY, { kind: "token", id: MINT, label: "$BONK", addedAt: "2026-12-17T00:00:00Z" });
		const { body } = await getCard(h, "token", MINT);
		expect(body).toMatchObject({ ok: false, error: "NOT_CONFIGURED" });
		expect(h.http.requests()).toHaveLength(0);
	});
});
