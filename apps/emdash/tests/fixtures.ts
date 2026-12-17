/** Response payloads shaped like the live StalkChain tools (data field of the tool result). */

export const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

export const ONCHAIN = {
	mint: MINT,
	name: "Bonk",
	symbol: "BONK",
	imageUrl: "https://example.com/bonk.png",
	holdersTotal: 912345,
	lpBurnedPercent: 100,
	mintAuthorityActive: false,
	freezeAuthorityActive: false,
	priceUsd: 0.00002345,
	marketCapUsd: 1_800_000_000,
	concentration: { top10Percent: 31.2, devPercent: 0 },
	launch: { source: "provider", sniperPercent: 0, insiderPercent: 0 },
	risk: { score: 1, rugged: false, verified: true, flags: [] },
	priceChangePercent: { "1h": 0.4, "24h": -4.2 },
};

export const KOL = {
	token: MINT,
	priceUsd: 0.00002345,
	trackedHolderCount: 37,
	trackedValueUsd: 125000,
	totalHolders: null,
	topHolders: [],
};

export const TRADER_REPORT = {
	identity: {
		handle: "sample_trader",
		userId: "u-sample-0001",
		displayName: "Sample Trader",
		verified: true,
		pnlUsd: 1520000,
		followers: 4200,
	},
	portfolio: {
		totalValueUsd: 830000,
		positions: 12,
		topHoldings: [{ symbol: "WIF" }, { symbol: "BONK" }, { symbol: "POPCAT" }, { symbol: "MEW" }],
	},
	closedPositions: { closedSampled: 100, wins: 61, losses: 39, winRatePct: 61.5 },
};

/** Wrap a payload the way POST /api/v1/tools/<tool> returns it. */
export function toolResult(tool: string, data: unknown): Response {
	return Response.json({
		data,
		credits: { charged: 250, remaining: 100000 },
		meta: { tool, generatedAt: "2026-12-17T12:00:00Z", durationMs: 120 },
	});
}

export const TOOL_URL = (tool: string) => `https://data.stalkchain.com/api/v1/tools/${tool}`;
