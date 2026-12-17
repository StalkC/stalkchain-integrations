import {
  formatCount,
  formatPct,
  formatPrice,
  formatUsd,
  shortAddress,
} from "src/card/format";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  cardToElements,
  cardToSvg,
  layoutCard,
  svgDataUrl,
  type CardLabels,
} from "src/card/render";
import type { TokenCard, TraderCard } from "src/card/types";
import { validateCardRequest } from "src/card/types";

const MINT = "So11111111111111111111111111111111111111112";

const LABELS: CardLabels = {
  solana: "Solana",
  price: "Price",
  change24h: "24h",
  holders: "Holders",
  trackedHolders: "Tracked traders holding",
  trackedValue: "Tracked traders' value",
  pnlAllTime: "Profit, all time",
  winRate: "Win rate",
  closedSample: (n) => `${n} closed trades`,
  trades: "Trades",
  followers: "Followers",
  portfolio: "Portfolio",
  verified: "Verified",
  source: "Live data from StalkChain",
};

const token: TokenCard = {
  kind: "token",
  mint: MINT,
  name: "Wrapped <SOL> & co",
  symbol: "SOL",
  priceUsd: 187.42,
  change24hPct: -2.35,
  holders: 3_200_000,
  trackedHolders: 42,
  trackedValueUsd: 1_250_000,
  generatedAt: "2026-12-17T10:30:00.000Z",
  notes: [],
};

const trader: TraderCard = {
  kind: "trader",
  handle: "ansem",
  displayName: "Ansem",
  verified: true,
  pnlUsd: 1_234_567,
  winRatePct: 61,
  closedSampled: 100,
  trades: 812,
  followers: 15_400,
  portfolioValueUsd: null,
  generatedAt: "2026-12-17T10:30:00.000Z",
  notes: [],
};

describe("format", () => {
  it("formats prices for large and tiny tokens", () => {
    expect(formatPrice(187.42)).toBe("$187.42");
    expect(formatPrice(1.23456)).toBe("$1.2346");
    expect(formatPrice(0.00001234567)).toBe("$0.00001235");
    expect(formatPrice(null)).toBe("—");
  });

  it("formats USD compactly with signs", () => {
    expect(formatUsd(1_250_000)).toBe("$1.3M");
    expect(formatUsd(-4200)).toBe("-$4,200");
    expect(formatUsd(1_234_567, "en-US", true)).toBe("+$1.2M");
    expect(formatUsd(Number.NaN)).toBe("—");
  });

  it("formats percents and counts", () => {
    expect(formatPct(-2.35)).toBe("-2.4%");
    expect(formatPct(12)).toBe("+12%");
    expect(formatPct(61, "en-US", false)).toBe("61%");
    expect(formatCount(3_200_000)).toBe("3.2M");
    expect(formatCount(812)).toBe("812");
    expect(formatCount(null)).toBe("—");
    expect(shortAddress(MINT)).toBe("So11…1112");
  });
});

describe("validateCardRequest", () => {
  it("accepts a mint and a handle (stripping @)", () => {
    expect(validateCardRequest({ kind: "token", query: ` ${MINT} ` })).toEqual({
      ok: true,
      value: { kind: "token", query: MINT },
    });
    expect(validateCardRequest({ kind: "trader", query: "@ansem" })).toEqual({
      ok: true,
      value: { kind: "trader", query: "ansem" },
    });
  });

  it("rejects bad input", () => {
    expect(validateCardRequest({ kind: "token", query: "0xabc" }).ok).toBe(
      false,
    );
    expect(validateCardRequest({ kind: "trader", query: "has space" }).ok).toBe(
      false,
    );
    expect(validateCardRequest({ kind: "wallet", query: MINT }).ok).toBe(false);
    expect(validateCardRequest(null).ok).toBe(false);
  });
});

describe("layoutCard", () => {
  it("lays out a token card with every stat", () => {
    const layout = layoutCard(token, LABELS);
    const texts = layout.texts.map((t) => t.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Wrapped <SOL> & co",
        "$SOL · So11…1112 · Solana",
        "$187.42",
        "-2.4% 24h",
        "3.2M",
        "42",
        "$1.3M",
        "Live data from StalkChain · Dec 17, 2026, 10:30 AM UTC",
      ]),
    );
    const change = layout.texts.find((t) => t.text === "-2.4% 24h");
    expect(change?.color).toBe("#ff7b7b");
    expect(layout.panels).toHaveLength(3);
    expect(layout.altText).toContain("Price $187.42");
    for (const t of layout.texts) {
      expect(t.left + t.width).toBeLessThanOrEqual(CARD_WIDTH);
      expect(t.top + t.fontSize).toBeLessThanOrEqual(CARD_HEIGHT);
    }
  });

  it("lays out a trader card and shows a dash for missing values", () => {
    const layout = layoutCard(trader, LABELS);
    const texts = layout.texts.map((t) => t.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        "@ansem",
        "Ansem · Verified",
        "+$1.2M",
        "61%",
        "100 closed trades",
        "812",
        "15.4K",
        "—",
      ]),
    );
    expect(layout.texts.find((t) => t.text === "+$1.2M")?.color).toBe(
      "#3ddc97",
    );
    expect(layout.panels).toHaveLength(4);
  });
});

describe("cardToSvg / svgDataUrl", () => {
  it("escapes text and stays inside Canva's SVG rules", () => {
    const svg = cardToSvg(layoutCard(token, LABELS));
    expect(svg).toContain("Wrapped &lt;SOL&gt; &amp; co");
    expect(svg).not.toMatch(/<(script|foreignObject|a |font|image)\b/i);
    expect(svg).toContain(`viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}"`);
  });

  it("encodes the SVG as a base64 data URL that round-trips (including non-ASCII)", () => {
    const svg = cardToSvg(layoutCard(token, LABELS));
    const url = svgDataUrl(svg);
    expect(url.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const decoded = Buffer.from(url.split(",")[1]!, "base64").toString("utf8");
    expect(decoded).toBe(svg);
    expect(decoded).toContain("·"); // non-ASCII survives UTF-8 encoding
  });
});

describe("cardToElements", () => {
  it("builds shapes then text elements with positions inside the card", () => {
    const elements = cardToElements(layoutCard(token, LABELS));
    const shapes = elements.filter((e) => e.type === "shape");
    const texts = elements.filter((e) => e.type === "text");
    expect(shapes).toHaveLength(4); // background + 3 panels
    expect(shapes[0]).toMatchObject({
      top: 0,
      left: 0,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
    });
    expect(
      texts.map((t) => (t.type === "text" ? t.children[0] : "")),
    ).toContain("$187.42");
    for (const e of elements) {
      expect(e.left).toBeGreaterThanOrEqual(0);
      expect(e.top).toBeGreaterThanOrEqual(0);
    }
    for (const s of shapes) {
      expect(s.type === "shape" && s.paths[0]?.d).toMatch(/^M 0 0 .* Z$/);
    }
    const colors = elements.map((e) =>
      e.type === "shape" ? e.paths[0]?.fill.color : e.color,
    );
    colors.forEach((c) => expect(c).toMatch(/^#[0-9a-f]{6}$/));
  });
});
