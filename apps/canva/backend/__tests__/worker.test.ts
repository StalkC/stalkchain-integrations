import type { Env, KV } from "../env";
import { handle } from "../worker";
import { base64url, sha256 } from "../crypto";

const MINT = "So11111111111111111111111111111111111111112";
const API_KEY = "sc_live_testkey_1234567890";
const REDIRECT = "https://www.canva.com/apps/oauth/authorized";
const ORIGIN = "https://app-aabbcc.canva-apps.com";
const BASE = "https://worker.test";

class MemoryKV implements KV {
  readonly store = new Map<string, { value: string; ttl?: number }>();
  async get(key: string) {
    return this.store.get(key)?.value ?? null;
  }
  async put(key: string, value: string, options?: { expirationTtl?: number }) {
    this.store.set(key, { value, ttl: options?.expirationTtl });
  }
  async delete(key: string) {
    this.store.delete(key);
  }
}

type Call = { url: string; init: RequestInit };
type Responder = (call: Call) => Response;

function stalkchain(responder: Responder) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init: RequestInit = {}) => {
    const call = { url, init };
    calls.push(call);
    return responder(call);
  };
  return { calls, fetchImpl };
}

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
const fail = (status: number, code: string, message: string) =>
  new Response(
    JSON.stringify({
      error: { code, message, retryable: false, next_steps: [] },
    }),
    {
      status,
    },
  );

function makeEnv(): Env & { TOKENS: MemoryKV } {
  return {
    TOKENS: new MemoryKV(),
    OAUTH_CLIENT_ID: "canva-client",
    OAUTH_CLIENT_SECRET: "s3cret",
    TOKEN_ENCRYPTION_KEY: btoa(
      String.fromCharCode(...new Uint8Array(32).fill(7)),
    ),
    ALLOWED_REDIRECT_URIS: `https://other.example/cb, ${REDIRECT}`,
    CANVA_APP_ORIGIN: ORIGIN,
    STALKCHAIN_BASE_URL: "https://data.stalkchain.test",
  };
}

const basic = (id: string, secret: string) =>
  `Basic ${btoa(`${id}:${secret}`)}`;

async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { verifier, challenge: await sha256(verifier) };
}

function authorizeParams(challenge: string) {
  return new URLSearchParams({
    response_type: "code",
    client_id: "canva-client",
    redirect_uri: REDIRECT,
    state: "state-123",
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "",
  });
}

/** Runs the whole connect flow and returns Canva's tokens. */
async function connect(
  env: Env,
  responder: Responder = () => ok({ data: {} }),
) {
  const { verifier, challenge } = await pkce();
  const sc = stalkchain(responder);
  const form = authorizeParams(challenge);
  form.set("api_key", API_KEY);
  const res = await handle(
    new Request(`${BASE}/oauth/authorize`, { method: "POST", body: form }),
    env,
    sc.fetchImpl,
  );
  expect(res.status).toBe(302);
  const location = new URL(res.headers.get("Location")!);
  const tokenRes = await handle(
    new Request(`${BASE}/oauth/token`, {
      method: "POST",
      headers: { Authorization: basic("canva-client", "s3cret") },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: location.searchParams.get("code")!,
        redirect_uri: REDIRECT,
        code_verifier: verifier,
      }),
    }),
    env,
  );
  expect(tokenRes.status).toBe(200);
  return (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    token_type: string;
  };
}

function cardRequest(accessToken: string, body: unknown) {
  return new Request(`${BASE}/api/card`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Origin: ORIGIN,
    },
    body: JSON.stringify(body),
  });
}

describe("OAuth: connect page", () => {
  it("renders the API key form for a valid request", async () => {
    const env = makeEnv();
    const { challenge } = await pkce();
    const res = await handle(
      new Request(`${BASE}/oauth/authorize?${authorizeParams(challenge)}`),
      env,
    );
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain('name="api_key"');
    expect(page).toContain("https://data.stalkchain.com/dashboard");
    expect(page).toContain("state-123");
    expect(res.headers.get("Content-Security-Policy")).toContain(
      "form-action 'self' https://www.canva.com",
    );
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
  });

  it.each([
    ["unknown client", { client_id: "nope" }, "Unknown client_id"],
    [
      "unregistered redirect",
      { redirect_uri: "https://evil.example/cb" },
      "not registered",
    ],
    ["missing PKCE", { code_challenge: "" }, "PKCE"],
    ["plain PKCE", { code_challenge_method: "plain" }, "PKCE"],
  ])("rejects %s without redirecting", async (_name, override, message) => {
    const env = makeEnv();
    const params = authorizeParams("abc");
    Object.entries(override).forEach(([k, v]) => params.set(k, v));
    const res = await handle(
      new Request(`${BASE}/oauth/authorize?${params}`),
      env,
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("Location")).toBeNull();
    expect(await res.text()).toContain(message);
  });
});

describe("OAuth: key submission", () => {
  it("rejects a value that is not a StalkChain key without calling the API", async () => {
    const env = makeEnv();
    const sc = stalkchain(() => ok({}));
    const form = authorizeParams("abc");
    form.set("api_key", "hello");
    const res = await handle(
      new Request(`${BASE}/oauth/authorize`, { method: "POST", body: form }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Keys start with sc_");
    expect(sc.calls).toHaveLength(0);
  });

  it("shows an error when StalkChain rejects the key", async () => {
    const env = makeEnv();
    const sc = stalkchain(() => fail(401, "unauthorized", "bad key"));
    const form = authorizeParams("abc");
    form.set("api_key", API_KEY);
    const res = await handle(
      new Request(`${BASE}/oauth/authorize`, { method: "POST", body: form }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("didn&#39;t accept this key");
    expect(sc.calls[0]!.url).toBe("https://data.stalkchain.test/api/v1/me");
    expect(env.TOKENS.store.size).toBe(0);
  });

  it("checks the key with /me, stores it encrypted and redirects with code + state", async () => {
    const env = makeEnv();
    const sc = stalkchain(() => ok({ credits: 1000 }));
    const form = authorizeParams("abc");
    form.set("api_key", API_KEY);
    const res = await handle(
      new Request(`${BASE}/oauth/authorize`, { method: "POST", body: form }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("Location")!);
    expect(`${location.origin}${location.pathname}`).toBe(REDIRECT);
    expect(location.searchParams.get("state")).toBe("state-123");
    expect(location.searchParams.get("code")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(
      (sc.calls[0]!.init.headers as Record<string, string>).Authorization,
    ).toBe(`Bearer ${API_KEY}`);
    const entries = [...env.TOKENS.store.entries()];
    expect(entries).toHaveLength(1);
    const [key, entry] = entries[0]!;
    expect(key).toMatch(/^code:/);
    expect(entry.ttl).toBe(300);
    expect(entry.value).not.toContain(API_KEY);
  });
});

describe("OAuth: token endpoint", () => {
  it("exchanges a code once, with PKCE and client auth", async () => {
    const env = makeEnv();
    const tokens = await connect(env);
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.expires_in).toBe(30 * 24 * 60 * 60);
    expect(tokens.access_token).not.toBe(tokens.refresh_token);
    for (const { value } of env.TOKENS.store.values()) {
      expect(value).not.toContain(API_KEY);
    }
  });

  it("refuses a wrong code_verifier, and the code is burned afterwards", async () => {
    const env = makeEnv();
    const { challenge } = await pkce();
    const form = authorizeParams(challenge);
    form.set("api_key", API_KEY);
    const sc = stalkchain(() => ok({}));
    const res = await handle(
      new Request(`${BASE}/oauth/authorize`, { method: "POST", body: form }),
      env,
      sc.fetchImpl,
    );
    const code = new URL(res.headers.get("Location")!).searchParams.get(
      "code",
    )!;
    const exchange = (verifier: string) =>
      handle(
        new Request(`${BASE}/oauth/token`, {
          method: "POST",
          headers: { Authorization: basic("canva-client", "s3cret") },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: REDIRECT,
            code_verifier: verifier,
          }),
        }),
        env,
      );
    const bad = await exchange("wrong-verifier");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: "invalid_grant" });
    const again = await exchange("wrong-verifier");
    expect(await again.json()).toMatchObject({
      error: "invalid_grant",
      error_description: "Unknown or expired code",
    });
  });

  it("rejects bad client credentials (header and body)", async () => {
    const env = makeEnv();
    const viaHeader = await handle(
      new Request(`${BASE}/oauth/token`, {
        method: "POST",
        headers: { Authorization: basic("canva-client", "wrong") },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: "x",
        }),
      }),
      env,
    );
    expect(viaHeader.status).toBe(401);
    const viaBody = await handle(
      new Request(`${BASE}/oauth/token`, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: "x",
          client_id: "canva-client",
          client_secret: "wrong",
        }),
      }),
      env,
    );
    expect(viaBody.status).toBe(401);
  });

  it("refreshes an access token with the refresh token (body credentials)", async () => {
    const env = makeEnv();
    const tokens = await connect(env);
    const res = await handle(
      new Request(`${BASE}/oauth/token`, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: tokens.refresh_token,
          client_id: "canva-client",
          client_secret: "s3cret",
        }),
      }),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      access_token: string;
      refresh_token: string;
    };
    expect(body.access_token).not.toBe(tokens.access_token);
    expect(body.refresh_token).toBe(tokens.refresh_token);
  });
});

describe("POST /api/card", () => {
  const onchain = {
    data: {
      mint: MINT,
      name: "Wrapped SOL",
      symbol: "SOL",
      priceUsd: 187.42,
      holdersTotal: 3_200_000,
      priceChangePercent: { "1h": 0.4, "24h": -2.35 },
    },
    credits: { remaining: 9000, charged: 250 },
    meta: { tool: "stalkchain_token_onchain", generatedAt: "", durationMs: 1 },
  };
  const holders = {
    data: { trackedHolderCount: 42, trackedValueUsd: 1_250_000 },
  };

  it("builds a token card from token_onchain + fomo_kol_holders with the user's key", async () => {
    const env = makeEnv();
    const { access_token } = await connect(env);
    const sc = stalkchain(({ url }) =>
      url.endsWith("/stalkchain_token_onchain") ? ok(onchain) : ok(holders),
    );
    const res = await handle(
      cardRequest(access_token, { kind: "token", query: ` ${MINT} ` }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    const { card } = (await res.json()) as { card: Record<string, unknown> };
    expect(card).toMatchObject({
      kind: "token",
      mint: MINT,
      name: "Wrapped SOL",
      symbol: "SOL",
      priceUsd: 187.42,
      change24hPct: -2.35,
      holders: 3_200_000,
      trackedHolders: 42,
      trackedValueUsd: 1_250_000,
      notes: [],
    });
    const byTool = Object.fromEntries(
      sc.calls.map((c) => [c.url.split("/").pop(), c]),
    );
    expect(
      JSON.parse(byTool.stalkchain_token_onchain!.init.body as string),
    ).toEqual({
      token: MINT,
    });
    expect(
      JSON.parse(byTool.stalkchain_fomo_kol_holders!.init.body as string),
    ).toEqual({
      address: MINT,
      limit: 5,
    });
    const headers = byTool.stalkchain_token_onchain!.init.headers as Record<
      string,
      string
    >;
    expect(headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(headers["X-Max-Credits"]).toBe("250");
    expect(
      sc.calls.every((c) =>
        c.url.startsWith("https://data.stalkchain.test/api/v1/tools/"),
      ),
    ).toBe(true);
  });

  it("keeps the token card when only the tracked-holders call fails, and says so", async () => {
    const env = makeEnv();
    const { access_token } = await connect(env);
    const sc = stalkchain(({ url }) =>
      url.endsWith("/stalkchain_token_onchain")
        ? ok(onchain)
        : fail(
            503,
            "upstream_unavailable",
            "Holder data is temporarily unavailable",
          ),
    );
    const res = await handle(
      cardRequest(access_token, { kind: "token", query: MINT }),
      env,
      sc.fetchImpl,
    );
    const { card } = (await res.json()) as { card: Record<string, unknown> };
    expect(card.trackedHolders).toBeNull();
    expect(card.notes).toEqual([
      "Tracked-trader holders unavailable: Holder data is temporarily unavailable",
    ]);
  });

  it("passes out-of-credits errors through", async () => {
    const env = makeEnv();
    const { access_token } = await connect(env);
    const sc = stalkchain(({ url }) =>
      url.endsWith("/stalkchain_token_onchain")
        ? ok(onchain)
        : fail(402, "insufficient_credits", "Top up your credits"),
    );
    const res = await handle(
      cardRequest(access_token, { kind: "token", query: MINT }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({
      error: { code: "insufficient_credits", message: "Top up your credits" },
    });
  });

  it("asks the app to reconnect when StalkChain no longer accepts the stored key", async () => {
    const env = makeEnv();
    const { access_token } = await connect(env);
    const sc = stalkchain(() => fail(401, "unauthorized", "Key revoked"));
    const res = await handle(
      cardRequest(access_token, { kind: "trader", query: "@ansem" }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      error: { code: "not_connected" },
    });
  });

  it("builds a trader card from fomo_trader_report", async () => {
    const env = makeEnv();
    const { access_token } = await connect(env);
    const sc = stalkchain(() =>
      ok({
        data: {
          identity: {
            handle: "ansem",
            displayName: "Ansem",
            verified: true,
            pnlUsd: 1_234_567,
            trades: 812,
            followers: 15_400,
          },
          portfolio: { totalValueUsd: 345_000 },
          closedPositions: { closedSampled: 100, winRatePct: 61 },
        },
      }),
    );
    const res = await handle(
      cardRequest(access_token, { kind: "trader", query: "@ansem" }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(200);
    const { card } = (await res.json()) as { card: Record<string, unknown> };
    expect(card).toMatchObject({
      kind: "trader",
      handle: "ansem",
      displayName: "Ansem",
      verified: true,
      pnlUsd: 1_234_567,
      winRatePct: 61,
      closedSampled: 100,
      trades: 812,
      followers: 15_400,
      portfolioValueUsd: 345_000,
    });
    expect(sc.calls).toHaveLength(1);
    expect(sc.calls[0]!.url).toBe(
      "https://data.stalkchain.test/api/v1/tools/stalkchain_fomo_trader_report",
    );
    expect(JSON.parse(sc.calls[0]!.init.body as string)).toEqual({
      trader: "ansem",
    });
    expect(
      (sc.calls[0]!.init.headers as Record<string, string>)["X-Max-Credits"],
    ).toBe("1000");
  });

  it("validates input before spending anything", async () => {
    const env = makeEnv();
    const { access_token } = await connect(env);
    const sc = stalkchain(() => ok({}));
    const res = await handle(
      cardRequest(access_token, { kind: "token", query: "not-a-mint" }),
      env,
      sc.fetchImpl,
    );
    expect(res.status).toBe(400);
    expect(sc.calls).toHaveLength(0);
  });

  it("refuses unknown tokens and does not send CORS headers to other origins", async () => {
    const env = makeEnv();
    const res = await handle(
      new Request(`${BASE}/api/card`, {
        method: "POST",
        headers: {
          Authorization: "Bearer made-up",
          Origin: "https://evil.example",
        },
        body: "{}",
      }),
      env,
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("answers the CORS preflight for the app origin", async () => {
    const res = await handle(
      new Request(`${BASE}/api/card`, {
        method: "OPTIONS",
        headers: { Origin: ORIGIN },
      }),
      makeEnv(),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain(
      "Authorization",
    );
  });
});

describe("OAuth: revocation", () => {
  it.each(["access_token", "refresh_token"] as const)(
    "revoking the %s disconnects the card endpoint and the refresh grant",
    async (which) => {
      const env = makeEnv();
      const tokens = await connect(env);
      const res = await handle(
        new Request(`${BASE}/oauth/revoke`, {
          method: "POST",
          headers: { Authorization: basic("canva-client", "s3cret") },
          body: new URLSearchParams({ token: tokens[which] }),
        }),
        env,
      );
      expect(res.status).toBe(200);
      const sc = stalkchain(() => ok({}));
      const cardRes = await handle(
        cardRequest(tokens.access_token, { kind: "trader", query: "ansem" }),
        env,
        sc.fetchImpl,
      );
      expect(cardRes.status).toBe(401);
      expect(sc.calls).toHaveLength(0);
      const refresh = await handle(
        new Request(`${BASE}/oauth/token`, {
          method: "POST",
          headers: { Authorization: basic("canva-client", "s3cret") },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: tokens.refresh_token,
          }),
        }),
        env,
      );
      expect(refresh.status).toBe(400);
    },
  );
});

describe("misc routes", () => {
  it("serves /health and 404s the rest", async () => {
    const env = makeEnv();
    expect((await handle(new Request(`${BASE}/health`), env)).status).toBe(200);
    expect((await handle(new Request(`${BASE}/nope`), env)).status).toBe(404);
  });
});
