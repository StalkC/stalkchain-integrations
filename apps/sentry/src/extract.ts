// Find Solana token mints and wallet addresses in a Sentry event.
//
// Two event shapes reach us: webhook events (tags as [key, value] pairs, exception.values) and REST API
// events (tags as {key, value} objects, exception inside entries[]). Both are handled.

export type Role = 'token' | 'wallet' | 'unknown';

export interface Target {
  address: string;
  role: Role;
  /** Where it was found, e.g. `tag token.mint` or `context solana.wallet`. */
  source: string;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_IN_TEXT = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

/** Programs and system mints that appear in every Solana stack trace and are never what a developer means. */
const IGNORED = new Set([
  '11111111111111111111111111111111',
  'So11111111111111111111111111111111111111112', // wrapped SOL
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  'ComputeBudget111111111111111111111111111111',
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
  'SysvarRent111111111111111111111111111111111',
  'SysvarC1ock11111111111111111111111111111111',
  'Vote111111111111111111111111111111111111111',
  'Stake11111111111111111111111111111111111111',
  'BPFLoaderUpgradeab1e11111111111111111111111',
  'AddressLookupTab1e1111111111111111111111111',
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
  'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc',
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8',
  'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK',
  'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo',
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCE8BnwNYB', // USDT
]);

const TOKEN_KEY = /(^|[._-])(mint|token|token_?mint|token_?address|coin|ca|contract|input_?mint|output_?mint|base_?mint|quote_?mint)$|mint$/i;
const WALLET_KEY = /(^|[._-])(wallet|wallet_?address|owner|signer|payer|pubkey|public_?key|authority|trader|user_?wallet)$|wallet$/i;

/** Solana addresses mix upper and lower case; this drops hex ids (Sentry event ids, hashes) that happen to fit base58. */
function looksLikeSolanaAddress(s: string): boolean {
  return BASE58.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s) && !IGNORED.has(s);
}

function roleOfKey(key: string): Role {
  if (TOKEN_KEY.test(key)) return 'token';
  if (WALLET_KEY.test(key)) return 'wallet';
  return 'unknown';
}

type Json = unknown;

function tagPairs(tags: Json): Array<[string, string]> {
  if (!Array.isArray(tags)) return [];
  const out: Array<[string, string]> = [];
  for (const t of tags) {
    if (Array.isArray(t) && typeof t[0] === 'string' && typeof t[1] === 'string') out.push([t[0], t[1]]);
    else if (t && typeof t === 'object') {
      const o = t as { key?: unknown; value?: unknown };
      if (typeof o.key === 'string' && typeof o.value === 'string') out.push([o.key, o.value]);
    }
  }
  return out;
}

/** Walk an object a few levels deep and yield [dotted.key, string value]. */
function* walk(obj: Json, prefix: string, depth: number): Generator<[string, string]> {
  if (depth < 0 || obj === null || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') yield [key, v];
    else if (Array.isArray(v)) {
      for (const item of v) if (typeof item === 'string') yield [key, item];
    } else if (v && typeof v === 'object') yield* walk(v, key, depth - 1);
  }
}

function exceptionTexts(event: Record<string, unknown>): string[] {
  const texts: string[] = [];
  const pushValues = (exc: unknown) => {
    const values = (exc as { values?: unknown } | undefined)?.values;
    if (!Array.isArray(values)) return;
    for (const v of values) {
      const value = (v as { value?: unknown }).value;
      if (typeof value === 'string') texts.push(value);
    }
  };
  pushValues(event.exception);
  if (Array.isArray(event.entries)) {
    for (const e of event.entries as Array<{ type?: string; data?: unknown }>) {
      if (e.type === 'exception') pushValues(e.data);
      if (e.type === 'message') {
        const m = (e.data as { formatted?: unknown } | undefined)?.formatted;
        if (typeof m === 'string') texts.push(m);
      }
    }
  }
  for (const k of ['message', 'title']) if (typeof event[k] === 'string') texts.push(event[k] as string);
  return texts;
}

export interface ExtractOptions {
  /** Extra tag/context keys the user named (exact match, case-insensitive), with the role they carry. */
  extraKeys?: Array<{ key: string; role: Role }>;
  /** Also scan exception messages for bare addresses (role unknown). */
  scanMessages?: boolean;
  /** Most addresses to return. */
  limit?: number;
}

const PRIORITY: Record<string, number> = { tag: 0, context: 1, extra: 2, user: 3, message: 4 };

export function extractTargets(event: Record<string, unknown>, options: ExtractOptions = {}): Target[] {
  const found: Array<Target & { rank: number }> = [];
  const extra = new Map((options.extraKeys ?? []).map((k) => [k.key.toLowerCase(), k.role]));
  const roleFor = (key: string): Role => extra.get(key.toLowerCase()) ?? roleOfKey(key);

  const consider = (kind: keyof typeof PRIORITY, key: string, value: string, forceRole?: Role) => {
    const v = value.trim();
    if (!looksLikeSolanaAddress(v)) return;
    const role = forceRole ?? roleFor(key);
    // A base58 string under an unrelated key (a request id, a cache key) is only kept from tags,
    // where a developer put it on purpose.
    if (role === 'unknown' && kind !== 'tag' && kind !== 'message') return;
    found.push({ address: v, role, source: `${kind} ${key}`, rank: PRIORITY[kind]! * 3 + (role === 'unknown' ? 2 : role === 'token' ? 0 : 1) });
  };

  for (const [k, v] of tagPairs(event.tags)) consider('tag', k, v);
  for (const [k, v] of walk(event.contexts, '', 3)) consider('context', k, v);
  for (const [k, v] of walk(event.extra ?? event.context, '', 3)) consider('extra', k, v);
  const user = event.user as Record<string, unknown> | undefined;
  if (user) {
    for (const k of ['id', 'username']) if (typeof user[k] === 'string') consider('user', `user.${k}`, user[k] as string, 'wallet');
    for (const [k, v] of walk(user.data, 'user.data', 2)) consider('user', k, v);
  }
  if (options.scanMessages) {
    for (const text of exceptionTexts(event)) for (const m of text.matchAll(BASE58_IN_TEXT)) consider('message', 'exception', m[0], 'unknown');
  }

  // One entry per address, keeping its most specific source; known roles beat unknown.
  const best = new Map<string, Target & { rank: number }>();
  for (const t of found) {
    const prev = best.get(t.address);
    if (!prev || t.rank < prev.rank) best.set(t.address, t);
  }
  return [...best.values()]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, options.limit ?? 3)
    .map(({ address, role, source }) => ({ address, role, source }));
}

/** Parse a free-text field (issue-link form) into targets. */
export function parseAddresses(text: string, role: Role, limit = 3): Target[] {
  const seen = new Set<string>();
  const out: Target[] = [];
  for (const m of text.matchAll(BASE58_IN_TEXT)) {
    if (!looksLikeSolanaAddress(m[0]) || seen.has(m[0])) continue;
    seen.add(m[0]);
    out.push({ address: m[0], role, source: 'entered by user' });
    if (out.length >= limit) break;
  }
  return out;
}

/** Parse the "extra keys" setting: `order.mint=token, buyer=wallet`. */
export function parseExtraKeys(spec: string | undefined): Array<{ key: string; role: Role }> {
  if (!spec) return [];
  return spec
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [key, role] = s.split('=').map((x) => x.trim());
      const r: Role = role === 'token' || role === 'wallet' ? role : 'unknown';
      return { key: key!, role: r };
    })
    .filter((k) => k.key.length > 0);
}
