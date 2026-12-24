export function usd(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  if (abs >= 1) return `${sign}$${abs.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (abs === 0) return '$0';
  // Three significant digits without trailing zeros: 0.000031 rather than 0.0000310.
  return `${sign}$${abs.toPrecision(3).replace(/(\.\d*?)0+$/, '$1')}`;
}

export function pct(value: unknown, digits = 1): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(digits)}%` : 'n/a';
}

export function num(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('en-US') : 'n/a';
}

export function yesNo(value: unknown, yes = 'Yes', no = 'No'): string {
  return value === true ? yes : value === false ? no : 'n/a';
}

export function short(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

/**
 * Text that anyone can choose (token symbols, trader names) made safe for Discord markdown: one
 * line, clipped, and escaped so it cannot add masked links, bare links, mentions or formatting.
 */
export function md(text: unknown, max = 80): string {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  const clipped = line.length > max ? `${line.slice(0, max - 1)}…` : line;
  return clipped.replace(/[\\*_~`|<>[\]()#@:/.-]/g, '\\$&');
}

/** Escapes text for HTML content and attribute values. */
export function html(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function signedUsd(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  return value > 0 ? `+${usd(value)}` : usd(value);
}
