export function formatUsd(n: number | undefined): string | undefined {
  if (n === undefined) return undefined;
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  if (a >= 1) return `${sign}$${a.toFixed(2)}`;
  if (a === 0) return '$0';
  return `${sign}$${a.toPrecision(3)}`;
}

export function formatPct(n: number | undefined, signed = false): string | undefined {
  if (n === undefined) return undefined;
  const s = `${Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(1)}%`;
  return signed && n > 0 ? `+${s}` : s;
}

export function formatCount(n: number | undefined): string | undefined {
  return n === undefined ? undefined : Math.round(n).toLocaleString('en-US');
}

/** Asana widget field text and names are limited to 40 characters. */
export function clip(s: string, max = 40): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
