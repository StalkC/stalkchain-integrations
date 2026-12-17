/**
 * Card layout, drawn two ways from the same model so they always match:
 * an SVG image (uploaded with @canva/asset) and an editable group of Canva
 * text elements on a shape background (added with @canva/design).
 */
import type { Card, TokenCard, TraderCard } from "./types";
import {
  formatCount,
  formatPct,
  formatPrice,
  formatUsd,
  shortAddress,
  tone,
} from "./format";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const COLORS = {
  background: "#1d2b8c",
  gradientFrom: "#1a1560",
  gradientTo: "#2d5ce8",
  panel: "#24379f",
  text: "#ffffff",
  muted: "#c9d3ff",
  up: "#3ddc97",
  down: "#ff7b7b",
};

/** Every visible string on the card, localized by the caller. */
export type CardLabels = {
  solana: string;
  price: string;
  change24h: string;
  holders: string;
  trackedHolders: string;
  trackedValue: string;
  pnlAllTime: string;
  winRate: string;
  closedSample: (n: number) => string;
  trades: string;
  followers: string;
  portfolio: string;
  verified: string;
  source: string;
};

export type TextItem = {
  text: string;
  left: number;
  top: number;
  width: number;
  fontSize: number;
  fontWeight: "normal" | "bold";
  color: string;
  textAlign: "start" | "end";
};

export type CardLayout = {
  width: number;
  height: number;
  texts: TextItem[];
  /** Rounded stat panels, drawn behind the stat texts. */
  panels: { left: number; top: number; width: number; height: number }[];
  altText: string;
};

const PAD = 64;
const toneColor = (n: number | null) =>
  tone(n) === "up"
    ? COLORS.up
    : tone(n) === "down"
      ? COLORS.down
      : COLORS.muted;

function text(
  t: string,
  left: number,
  top: number,
  width: number,
  fontSize: number,
  opts: Partial<Pick<TextItem, "fontWeight" | "color" | "textAlign">> = {},
): TextItem {
  return {
    text: t,
    left,
    top,
    width,
    fontSize,
    fontWeight: opts.fontWeight ?? "normal",
    color: opts.color ?? COLORS.text,
    textAlign: opts.textAlign ?? "start",
  };
}

/** Three or four equal stat panels along the bottom of the card. */
function statRow(
  stats: { label: string; value: string; sub?: string; color?: string }[],
): Pick<CardLayout, "texts" | "panels"> {
  const gap = 24;
  const top = 330;
  const height = 170;
  const width =
    (CARD_WIDTH - PAD * 2 - gap * (stats.length - 1)) / stats.length;
  const texts: TextItem[] = [];
  const panels: CardLayout["panels"] = [];
  stats.forEach((s, i) => {
    const left = PAD + i * (width + gap);
    panels.push({ left, top, width, height });
    texts.push(
      text(s.label, left + 24, top + 24, width - 48, 24, {
        color: COLORS.muted,
      }),
    );
    texts.push(
      text(s.value, left + 24, top + 62, width - 48, 48, {
        fontWeight: "bold",
        color: s.color ?? COLORS.text,
      }),
    );
    if (s.sub) {
      texts.push(
        text(s.sub, left + 24, top + 122, width - 48, 22, {
          color: COLORS.muted,
        }),
      );
    }
  });
  return { texts, panels };
}

function footer(card: Card, labels: CardLabels, locale: string): TextItem {
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(card.generatedAt));
  return text(
    `${labels.source} · ${when} UTC`,
    PAD,
    552,
    CARD_WIDTH - PAD * 2,
    22,
    {
      color: COLORS.muted,
    },
  );
}

function tokenLayout(
  card: TokenCard,
  labels: CardLabels,
  locale: string,
): CardLayout {
  const title = card.name ?? card.symbol ?? shortAddress(card.mint);
  const subtitle = [
    card.symbol ? `$${card.symbol}` : null,
    shortAddress(card.mint),
    labels.solana,
  ]
    .filter(Boolean)
    .join(" · ");
  const price = formatPrice(card.priceUsd, locale);
  const change = formatPct(card.change24hPct, locale);
  const row = statRow([
    { label: labels.holders, value: formatCount(card.holders, locale) },
    {
      label: labels.trackedHolders,
      value: formatCount(card.trackedHolders, locale),
    },
    {
      label: labels.trackedValue,
      value: formatUsd(card.trackedValueUsd, locale),
    },
  ]);
  return {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    panels: row.panels,
    texts: [
      text(title, PAD, 72, 620, 56, { fontWeight: "bold" }),
      text(subtitle, PAD, 150, 620, 28, { color: COLORS.muted }),
      text(labels.price, 700, 72, CARD_WIDTH - PAD - 700, 24, {
        color: COLORS.muted,
        textAlign: "end",
      }),
      text(price, 600, 104, CARD_WIDTH - PAD - 600, 64, {
        fontWeight: "bold",
        textAlign: "end",
      }),
      text(
        `${change} ${labels.change24h}`,
        700,
        192,
        CARD_WIDTH - PAD - 700,
        32,
        {
          fontWeight: "bold",
          color: toneColor(card.change24hPct),
          textAlign: "end",
        },
      ),
      ...row.texts,
      footer(card, labels, locale),
    ],
    altText: `${title} ${subtitle}: ${labels.price} ${price}, ${change} ${labels.change24h}, ${labels.holders} ${formatCount(card.holders, locale)}, ${labels.trackedHolders} ${formatCount(card.trackedHolders, locale)}`,
  };
}

function traderLayout(
  card: TraderCard,
  labels: CardLabels,
  locale: string,
): CardLayout {
  const title = `@${card.handle}`;
  const subtitle = [card.displayName, card.verified ? labels.verified : null]
    .filter(Boolean)
    .join(" · ");
  const pnl = formatUsd(card.pnlUsd, locale, true);
  const row = statRow([
    {
      label: labels.winRate,
      value: formatPct(card.winRatePct, locale, false),
      sub:
        card.closedSampled != null
          ? labels.closedSample(card.closedSampled)
          : undefined,
    },
    { label: labels.trades, value: formatCount(card.trades, locale) },
    { label: labels.followers, value: formatCount(card.followers, locale) },
    {
      label: labels.portfolio,
      value: formatUsd(card.portfolioValueUsd, locale),
    },
  ]);
  return {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    panels: row.panels,
    texts: [
      text(title, PAD, 72, 620, 56, { fontWeight: "bold" }),
      text(subtitle || " ", PAD, 150, 620, 28, { color: COLORS.muted }),
      text(labels.pnlAllTime, 700, 72, CARD_WIDTH - PAD - 700, 24, {
        color: COLORS.muted,
        textAlign: "end",
      }),
      text(pnl, 560, 104, CARD_WIDTH - PAD - 560, 72, {
        fontWeight: "bold",
        color: toneColor(card.pnlUsd),
        textAlign: "end",
      }),
      ...row.texts,
      footer(card, labels, locale),
    ],
    altText: `${title}${subtitle ? ` (${subtitle})` : ""}: ${labels.pnlAllTime} ${pnl}, ${labels.winRate} ${formatPct(card.winRatePct, locale, false)}, ${labels.trades} ${formatCount(card.trades, locale)}`,
  };
}

export function layoutCard(
  card: Card,
  labels: CardLabels,
  locale = "en-US",
): CardLayout {
  return card.kind === "token"
    ? tokenLayout(card, labels, locale)
    : traderLayout(card, labels, locale);
}

const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) =>
    c === "<"
      ? "&lt;"
      : c === ">"
        ? "&gt;"
        : c === "&"
          ? "&amp;"
          : c === "'"
            ? "&apos;"
            : "&quot;",
  );

/** SVG within Canva's upload rules: no scripts, fonts, links or foreignObject. */
export function cardToSvg(layout: CardLayout): string {
  const panels = layout.panels
    .map(
      (p) =>
        `<rect x="${p.left}" y="${p.top}" width="${p.width}" height="${p.height}" rx="20" fill="${COLORS.panel}" fill-opacity="0.85"/>`,
    )
    .join("");
  const texts = layout.texts
    .map((t) => {
      const x = t.textAlign === "end" ? t.left + t.width : t.left;
      const y = t.top + Math.round(t.fontSize * 0.85);
      return `<text x="${x}" y="${y}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="${t.fontSize}" font-weight="${t.fontWeight}" fill="${t.color}" text-anchor="${t.textAlign === "end" ? "end" : "start"}">${escapeXml(t.text)}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${COLORS.gradientFrom}"/><stop offset="1" stop-color="${COLORS.gradientTo}"/></linearGradient></defs><rect width="${layout.width}" height="${layout.height}" fill="url(#bg)"/>${panels}${texts}</svg>`;
}

/** base64 data URL, as @canva/asset requires (`;base64`). */
export function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

/** Editable version: a background shape, one shape per stat panel, then text elements. */
export function cardToElements(layout: CardLayout) {
  const rect = (w: number, h: number) => `M 0 0 H ${w} V ${h} H 0 Z`;
  const shape = (
    left: number,
    top: number,
    width: number,
    height: number,
    color: string,
  ) => ({
    type: "shape" as const,
    top,
    left,
    width,
    height,
    viewBox: { top: 0, left: 0, width, height },
    paths: [{ d: rect(width, height), fill: { color } }],
  });
  return [
    shape(0, 0, layout.width, layout.height, COLORS.background),
    ...layout.panels.map((p) =>
      shape(p.left, p.top, p.width, p.height, COLORS.panel),
    ),
    ...layout.texts.map((t) => ({
      type: "text" as const,
      children: [t.text],
      top: t.top,
      left: t.left,
      width: t.width,
      fontSize: t.fontSize,
      fontWeight: t.fontWeight,
      color: t.color,
      textAlign: t.textAlign,
    })),
  ];
}
