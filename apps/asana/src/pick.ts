// Tool payloads are tool-specific JSON. These helpers find a field by name anywhere in the
// first few levels, so the widget keeps working if a field moves inside the payload.

type Json = unknown;

function* walk(value: Json, depth: number): Generator<Record<string, unknown>> {
  if (depth < 0 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    // Only look into the first element of arrays (e.g. `[ { token } ]` from batch tools).
    if (value.length) yield* walk(value[0], depth - 1);
    return;
  }
  const obj = value as Record<string, unknown>;
  yield obj;
  for (const v of Object.values(obj)) yield* walk(v, depth - 1);
}

function get(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    const rec = cur as Record<string, unknown>;
    const key = Object.keys(rec).find((k) => k.toLowerCase() === part.toLowerCase());
    if (key === undefined) return undefined;
    cur = rec[key];
  }
  return cur;
}

function first<T>(value: Json, paths: string[], accept: (v: unknown) => T | undefined, depth = 4): T | undefined {
  for (const path of paths) {
    for (const obj of walk(value, depth)) {
      const got = accept(get(obj, path));
      if (got !== undefined) return got;
    }
  }
  return undefined;
}

export function pickNumber(value: Json, paths: string[]): number | undefined {
  return first(value, paths, (v) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
  });
}

export function pickString(value: Json, paths: string[]): string | undefined {
  return first(value, paths, (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined));
}

export function pickBoolean(value: Json, paths: string[]): boolean | undefined {
  return first(value, paths, (v) => (typeof v === 'boolean' ? v : undefined));
}

export function pickArray(value: Json, paths: string[]): unknown[] | undefined {
  return first(value, paths, (v) => (Array.isArray(v) ? v : undefined));
}

/** An authority field is "live" when it holds an address or `true`; null/false/"" means revoked. */
export function pickAuthorityLive(value: Json, paths: string[]): boolean | undefined {
  return first(value, paths, (v) => {
    if (typeof v === 'boolean') return v;
    if (v === null) return false;
    if (typeof v === 'string') return v.trim() !== '' && v !== 'null';
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (typeof o.live === 'boolean') return o.live;
      if (typeof o.enabled === 'boolean') return o.enabled;
      if (typeof o.revoked === 'boolean') return !o.revoked;
    }
    return undefined;
  });
}
