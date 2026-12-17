import type { Card, CardRequest } from "./card/types";

/** The Worker that holds the user's StalkChain key (backend/worker.ts). Set by CANVA_BACKEND_HOST at build time. */
export const CARD_URL = `${BACKEND_HOST}/api/card`;

export class CardApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CardApiError";
  }
  /** The access token is unknown or the StalkChain key was revoked: the user must connect again. */
  get needsReconnect(): boolean {
    return this.code === "not_connected";
  }
}

export async function fetchCard(
  accessToken: string,
  request: CardRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<Card> {
  const res = await fetchImpl(CARD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(request),
  });
  const body = (await res.json().catch(() => null)) as {
    card?: Card;
    error?: { code?: string; message?: string };
  } | null;
  if (!res.ok || !body?.card) {
    throw new CardApiError(
      res.status,
      body?.error?.code ?? `http_${res.status}`,
      body?.error?.message ?? `Request failed (${res.status})`,
    );
  }
  return body.card;
}
