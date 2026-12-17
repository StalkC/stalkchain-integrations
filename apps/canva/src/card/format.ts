/** Number formatting for cards. Every formatter prints an em dash for a missing value. */
export const MISSING = "—";

const isNum = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n);

/** Token price: small prices keep 4 significant digits ($0.00001234), larger ones 2-4 decimals. */
export function formatPrice(n: number | null, locale = "en-US"): string {
  if (!isNum(n)) return MISSING;
  const opts: Intl.NumberFormatOptions =
    n !== 0 && Math.abs(n) < 1
      ? { maximumSignificantDigits: 4 }
      : { minimumFractionDigits: 2, maximumFractionDigits: n < 100 ? 4 : 2 };
  return `$${new Intl.NumberFormat(locale, opts).format(n)}`;
}

/** USD amount, compact above 100k ($1.2M). `sign` adds + for gains. */
export function formatUsd(
  n: number | null,
  locale = "en-US",
  sign = false,
): string {
  if (!isNum(n)) return MISSING;
  const abs = Math.abs(n);
  const body = new Intl.NumberFormat(locale, {
    notation: abs >= 100_000 ? "compact" : "standard",
    maximumFractionDigits: abs >= 100_000 ? 1 : 0,
  }).format(abs);
  const prefix = n < 0 ? "-" : sign && n > 0 ? "+" : "";
  return `${prefix}$${body}`;
}

/** Signed percent: +12.3%. */
export function formatPct(
  n: number | null,
  locale = "en-US",
  sign = true,
): string {
  if (!isNum(n)) return MISSING;
  const body = new Intl.NumberFormat(locale, {
    maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1,
  }).format(Math.abs(n));
  const prefix = n < 0 ? "-" : sign && n > 0 ? "+" : "";
  return `${prefix}${body}%`;
}

/** Counts, compact above 10k (12.3K). */
export function formatCount(n: number | null, locale = "en-US"): string {
  if (!isNum(n)) return MISSING;
  return new Intl.NumberFormat(locale, {
    notation: Math.abs(n) >= 10_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(n);
}

export type Tone = "up" | "down" | "flat";
export const tone = (n: number | null): Tone =>
  !isNum(n) || n === 0 ? "flat" : n > 0 ? "up" : "down";

/** Short form of a mint for display: 7xKX…gAsU */
export const shortAddress = (a: string): string =>
  a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
