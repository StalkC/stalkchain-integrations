/**
 * Builds a card from StalkChain tools (names and args from openapi/openapi.json):
 * - token: stalkchain_token_onchain { token } (250 credits) + stalkchain_fomo_kol_holders { address, limit } (500)
 * - trader: stalkchain_fomo_trader_report { trader } (1,000)
 */
import type { TokenCard, TraderCard } from "../src/card/types";
import { StalkChainError, type StalkChain } from "./stalkchain";

export const TOOLS = {
  tokenOnchain: { name: "stalkchain_token_onchain", credits: 250 },
  kolHolders: { name: "stalkchain_fomo_kol_holders", credits: 500 },
  traderReport: { name: "stalkchain_fomo_trader_report", credits: 1000 },
} as const;

type Onchain = {
  mint?: string;
  name?: string;
  symbol?: string;
  priceUsd?: number;
  holdersTotal?: number;
  priceChangePercent?: Record<string, number>;
};
type KolHolders = { trackedHolderCount?: number; trackedValueUsd?: number };
type TraderReport = {
  identity?: {
    handle?: string;
    displayName?: string;
    verified?: boolean;
    pnlUsd?: number;
    trades?: number;
    followers?: number;
  };
  portfolio?: { totalValueUsd?: number };
  closedPositions?: { closedSampled?: number; winRatePct?: number } | null;
};

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

/** Auth and billing errors must reach the user; anything else on the secondary call only blanks its fields. */
const isFatal = (e: unknown) =>
  e instanceof StalkChainError && [401, 402, 403].includes(e.status);

export async function buildTokenCard(
  client: StalkChain,
  mint: string,
  now = new Date(),
): Promise<TokenCard> {
  const [onchainRes, holdersRes] = await Promise.allSettled([
    client.call<Onchain>(
      TOOLS.tokenOnchain.name,
      { token: mint },
      TOOLS.tokenOnchain.credits,
    ),
    client.call<KolHolders>(
      TOOLS.kolHolders.name,
      { address: mint, limit: 5 },
      TOOLS.kolHolders.credits,
    ),
  ]);
  if (onchainRes.status === "rejected") throw onchainRes.reason;
  if (holdersRes.status === "rejected" && isFatal(holdersRes.reason)) {
    throw holdersRes.reason;
  }
  const o = onchainRes.value.data ?? {};
  const h =
    holdersRes.status === "fulfilled" ? (holdersRes.value.data ?? {}) : {};
  const notes: string[] = [];
  if (holdersRes.status === "rejected") {
    const reason = holdersRes.reason as Error;
    notes.push(`Tracked-trader holders unavailable: ${reason.message}`);
  }
  return {
    kind: "token",
    mint,
    name: str(o.name),
    symbol: str(o.symbol),
    priceUsd: num(o.priceUsd),
    change24hPct: num(o.priceChangePercent?.["24h"]),
    holders: num(o.holdersTotal),
    trackedHolders: num(h.trackedHolderCount),
    trackedValueUsd: num(h.trackedValueUsd),
    generatedAt: now.toISOString(),
    notes,
  };
}

export async function buildTraderCard(
  client: StalkChain,
  handle: string,
  now = new Date(),
): Promise<TraderCard> {
  const res = await client.call<TraderReport>(
    TOOLS.traderReport.name,
    { trader: handle },
    TOOLS.traderReport.credits,
  );
  const r = res.data ?? {};
  const id = r.identity ?? {};
  return {
    kind: "trader",
    handle: str(id.handle) ?? handle,
    displayName: str(id.displayName),
    verified: id.verified === true,
    pnlUsd: num(id.pnlUsd),
    winRatePct: num(r.closedPositions?.winRatePct),
    closedSampled: num(r.closedPositions?.closedSampled),
    trades: num(id.trades),
    followers: num(id.followers),
    portfolioValueUsd: num(r.portfolio?.totalValueUsd),
    generatedAt: now.toISOString(),
    notes: [],
  };
}
