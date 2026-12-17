/** What an issue or comment mentions that StalkChain can research. */
export interface Mention {
  kind: 'token' | 'trader';
  value: string;
}

export const MAX_MENTIONS = 3;

// Base58 run of 32-44 chars not touching other base58 chars.
const MINT_RE = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;
// `trader:handle` or `trader:@handle`. A bare @mention in Linear is a Linear user, so it is not used.
const TRADER_RE = /(?<![\w])trader:\s*@?([A-Za-z0-9_.]{2,32})/gi;

/**
 * Real Solana mints mix digits, upper and lower case; long plain words (which can also be base58)
 * almost never do, so this keeps false positives (and wasted credits) down.
 */
export function looksLikeMint(s: string): boolean {
  return /\d/.test(s) && /[A-Z]/.test(s) && /[a-z]/.test(s);
}

export function extractMentions(text: string, max = MAX_MENTIONS): Mention[] {
  const out: Mention[] = [];
  const seen = new Set<string>();
  const push = (m: Mention) => {
    const key = `${m.kind}:${m.kind === 'trader' ? m.value.toLowerCase() : m.value}`;
    if (seen.has(key) || out.length >= max) return;
    seen.add(key);
    out.push(m);
  };
  for (const m of text.matchAll(TRADER_RE)) push({ kind: 'trader', value: m[1]!.replace(/\.+$/, '') });
  for (const m of text.matchAll(MINT_RE)) if (looksLikeMint(m[0])) push({ kind: 'token', value: m[0] });
  return out;
}

export function mentionKey(m: Mention): string {
  return `${m.kind}:${m.kind === 'trader' ? m.value.toLowerCase() : m.value}`;
}
