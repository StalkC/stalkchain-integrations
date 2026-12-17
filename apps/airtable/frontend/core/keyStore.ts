/**
 * Where the user's StalkChain API key lives.
 *
 * - 'base': globalConfig. Synced to every collaborator of the base who opens the extension, so anyone
 *   in the base can use (and read) the key. Only editors and above can set it.
 * - 'browser': localStorage in this browser only, scoped to the base. Not shared with collaborators;
 *   each person enters their own key. The Blocks SDK has no per-user storage, so this is the per-user option.
 */
export type KeyScope = 'base' | 'browser';

export interface ConfigLike {
  get(key: string): unknown;
  setAsync(key: string, value: unknown): Promise<void>;
  hasPermissionToSet(key?: string, value?: unknown): boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const CONFIG_KEY = 'stalkchainApiKey';

export function browserKeyName(baseId: string): string {
  return `stalkchain:apiKey:${baseId}`;
}

export function looksLikeApiKey(value: string): boolean {
  return /^sc_[A-Za-z0-9_-]{8,}$/.test(value.trim());
}

/** The key to use: this browser's own key wins over the shared base key. */
export function readApiKey(config: ConfigLike, storage: StorageLike | null, baseId: string): { key: string; scope: KeyScope } | null {
  const own = storage?.getItem(browserKeyName(baseId));
  if (own) return { key: own, scope: 'browser' };
  const shared = config.get(CONFIG_KEY);
  if (typeof shared === 'string' && shared) return { key: shared, scope: 'base' };
  return null;
}

export async function saveApiKey(
  config: ConfigLike,
  storage: StorageLike | null,
  baseId: string,
  scope: KeyScope,
  key: string,
): Promise<void> {
  const value = key.trim();
  if (scope === 'browser') {
    if (!storage) throw new Error('This browser does not allow local storage. Save the key to the base instead.');
    storage.setItem(browserKeyName(baseId), value);
    return;
  }
  if (!config.hasPermissionToSet(CONFIG_KEY, value)) {
    throw new Error('Only base editors can save a shared key. Save it to this browser instead.');
  }
  await config.setAsync(CONFIG_KEY, value);
}

export async function clearApiKey(config: ConfigLike, storage: StorageLike | null, baseId: string, scope: KeyScope): Promise<void> {
  if (scope === 'browser') {
    storage?.removeItem(browserKeyName(baseId));
    return;
  }
  if (config.hasPermissionToSet(CONFIG_KEY, undefined)) await config.setAsync(CONFIG_KEY, undefined);
}

/** localStorage can throw in sandboxed iframes with storage blocked; treat that as "no browser storage". */
export function safeLocalStorage(): StorageLike | null {
  try {
    const s = globalThis.localStorage;
    const probe = '__stalkchain_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
