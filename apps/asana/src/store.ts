import { decrypt, encrypt } from './crypto';
import type { Env } from './env';

// KV layout:
//   sckey:user:<userGid>       encrypted StalkChain API key of one Asana user
//   sckey:ws:<workspaceGid>    encrypted key a user chose to share with the whole workspace
//   asana:<userGid>            encrypted Asana OAuth tokens (JSON)
//   state:<uuid>               OAuth state (10 min)
//   setup:<uuid>               connect-key session after OAuth (15 min)
//   rule:<actionId>            rule action configuration
//   idem:<idempotencyKey>      stored rule action response (24 h)
//   seen:<actionId>:<eventId>  alert already turned into a subtask (30 days)
//   cache:<resource>           research payload (5 min)

export async function saveStalkChainKey(env: Env, userGid: string, apiKey: string, shareWorkspace?: string): Promise<void> {
  const sealed = await encrypt(env.ENCRYPTION_KEY, apiKey);
  await env.STORE.put(`sckey:user:${userGid}`, sealed);
  if (shareWorkspace) await env.STORE.put(`sckey:ws:${shareWorkspace}`, sealed);
}

/** The user's own key first, then a key someone shared with the workspace. */
export async function getStalkChainKey(env: Env, userGid: unknown, workspaceGid: unknown): Promise<string | null> {
  const keys: string[] = [];
  if (typeof userGid === 'string' && userGid) keys.push(`sckey:user:${userGid}`);
  if (typeof workspaceGid === 'string' && workspaceGid) keys.push(`sckey:ws:${workspaceGid}`);
  for (const k of keys) {
    const sealed = await env.STORE.get(k);
    if (sealed) return decrypt(env.ENCRYPTION_KEY, sealed);
  }
  return null;
}

export async function putJson(env: Env, key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  await env.STORE.put(key, JSON.stringify(value), ttlSeconds ? { expirationTtl: ttlSeconds } : undefined);
}

export async function getJson<T>(env: Env, key: string): Promise<T | null> {
  const raw = await env.STORE.get(key);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function putSecretJson(env: Env, key: string, value: unknown): Promise<void> {
  await env.STORE.put(key, await encrypt(env.ENCRYPTION_KEY, JSON.stringify(value)));
}

export async function getSecretJson<T>(env: Env, key: string): Promise<T | null> {
  const sealed = await env.STORE.get(key);
  return sealed ? (JSON.parse(await decrypt(env.ENCRYPTION_KEY, sealed)) as T) : null;
}
