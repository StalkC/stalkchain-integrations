// StalkChain API keys in the STALKCHAIN_KEYS KV namespace: one encrypted record per server or user.
import { decryptSecret, encryptSecret } from './crypto';
import type { Env } from './env';

/** Whose key it is. Also the KV key and the encryption context. */
export type Owner = `guild:${string}` | `user:${string}`;

interface StoredKey {
  /** AES-GCM sealed API key (see crypto.ts). */
  apiKeyEnc: string;
  /** Last 4 characters, to show which key is connected without revealing it. */
  keyHint: string;
  /** Unix ms of the last write, which is also when the expiry below started counting. */
  writtenAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Discord sends HTTP apps no event when a server removes them, so a server's key would otherwise
 * stay stored for good. Records expire after 90 days without a lookup.
 */
const EXPIRY_SECONDS = (90 * DAY_MS) / 1000;
const REFRESH_AFTER_MS = 7 * DAY_MS;

async function write(env: Env, owner: Owner, record: Omit<StoredKey, 'writtenAt'>): Promise<void> {
  await env.STALKCHAIN_KEYS.put(owner, JSON.stringify({ ...record, writtenAt: Date.now() }), { expirationTtl: EXPIRY_SECONDS });
}

export async function saveKey(env: Env, owner: Owner, apiKey: string): Promise<void> {
  await write(env, owner, {
    apiKeyEnc: await encryptSecret(env.SETTINGS_ENCRYPTION_KEY, apiKey, owner),
    keyHint: `sc_…${apiKey.slice(-4)}`,
  });
}

export async function loadKey(env: Env, owner: Owner): Promise<{ apiKey: string; keyHint: string } | undefined> {
  const record = await env.STALKCHAIN_KEYS.get<StoredKey>(owner, 'json');
  if (!record) return undefined;
  let apiKey: string;
  try {
    apiKey = await decryptSecret(env.SETTINGS_ENCRYPTION_KEY, record.apiKeyEnc, owner);
  } catch (e) {
    // Only happens after SETTINGS_ENCRYPTION_KEY changed. The key is gone for good, so the caller
    // treats it as not connected, which tells people to connect again.
    console.error(`stored key for ${owner} cannot be decrypted: ${e}`);
    return undefined;
  }
  if (Date.now() - record.writtenAt > REFRESH_AFTER_MS) await write(env, owner, record);
  return { apiKey, keyHint: record.keyHint };
}

export async function deleteKey(env: Env, owner: Owner): Promise<void> {
  await env.STALKCHAIN_KEYS.delete(owner);
}
