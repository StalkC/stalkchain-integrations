export type Chain = 'solana' | 'evm';

const SOLANA_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_RE = /^0x[0-9a-fA-F]{40}$/;

/** Normalise a cell value to an address, or null when it does not look like one. */
export function parseAddress(raw: unknown): { address: string; chain: Chain } | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (SOLANA_RE.test(value)) return { address: value, chain: 'solana' };
  // EVM addresses are case-insensitive; lower-case them so duplicates collapse into one call.
  if (EVM_RE.test(value)) return { address: value.toLowerCase(), chain: 'evm' };
  return null;
}
