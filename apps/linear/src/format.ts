export function str(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
}

export function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

export function usd(v: unknown): string | undefined {
  const n = num(v);
  if (n === undefined) return undefined;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}k`;
  if (abs >= 1) return `${sign}$${abs.toFixed(2)}`;
  return `${sign}$${abs.toPrecision(3)}`;
}

export function shortAddr(a: string): string {
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

/** Explorer link for a token, so Linear readers can click through. */
export function explorerUrl(address: string, chain?: string): string | undefined {
  const c = (chain ?? '').toLowerCase();
  if (c === 'solana' || (!c && !address.startsWith('0x'))) return `https://solscan.io/token/${address}`;
  if (c === 'ethereum' || c === 'eth') return `https://etherscan.io/token/${address}`;
  if (c === 'base') return `https://basescan.org/token/${address}`;
  if (c === 'bsc') return `https://bscscan.com/token/${address}`;
  return undefined;
}

/** Markdown inline code that cannot be broken out of by backticks in the value. */
export function code(s: string): string {
  return '`' + s.replace(/`/g, "'") + '`';
}

/** Strip characters that would turn third-party text into Markdown links or headings. */
export function plain(s: string, max = 500): string {
  return s.replace(/[[\]<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** ISO string from an ISO string or unix seconds/millis. */
export function toIso(v: unknown): string | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  if (typeof v === 'string' && v.trim()) {
    if (/^\d+$/.test(v.trim())) return toIso(Number(v));
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
  }
  return undefined;
}
