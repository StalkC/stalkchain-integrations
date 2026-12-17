/**
 * The card contract between the Worker (backend/) and the Canva app (src/).
 * Every metric is `null` when StalkChain had no value for it: never 0.
 */
export type CardKind = "token" | "trader";

export type TokenCard = {
  kind: "token";
  mint: string;
  name: string | null;
  symbol: string | null;
  priceUsd: number | null;
  change24hPct: number | null;
  /** All on-chain holders (stalkchain_token_onchain). */
  holders: number | null;
  /** Tracked traders / KOLs holding it (stalkchain_fomo_kol_holders). */
  trackedHolders: number | null;
  trackedValueUsd: number | null;
  generatedAt: string;
  /** Plain-language notes about missing parts of the card. */
  notes: string[];
};

export type TraderCard = {
  kind: "trader";
  handle: string;
  displayName: string | null;
  verified: boolean;
  pnlUsd: number | null;
  winRatePct: number | null;
  closedSampled: number | null;
  trades: number | null;
  followers: number | null;
  portfolioValueUsd: number | null;
  generatedAt: string;
  notes: string[];
};

export type Card = TokenCard | TraderCard;

export type CardRequest = { kind: CardKind; query: string };

/** Solana mint: base58, 32-44 chars. */
export const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** FOMO handle, with or without a leading @. */
export const TRADER_HANDLE = /^@?[A-Za-z0-9_.-]{1,64}$/;

export function validateCardRequest(
  input: unknown,
): { ok: true; value: CardRequest } | { ok: false; error: string } {
  const body = input as Partial<CardRequest> | null;
  if (!body || (body.kind !== "token" && body.kind !== "trader")) {
    return { ok: false, error: 'kind must be "token" or "trader"' };
  }
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (body.kind === "token" && !SOLANA_MINT.test(query)) {
    return { ok: false, error: "Enter a Solana token mint address" };
  }
  if (body.kind === "trader" && !TRADER_HANDLE.test(query)) {
    return { ok: false, error: "Enter a trader handle, for example @ansem" };
  }
  return {
    ok: true,
    value: {
      kind: body.kind,
      query: body.kind === "trader" ? query.replace(/^@/, "") : query,
    },
  };
}
