export interface Env {
  STORE: KVNamespace;
  /** Public https URL of this worker (no trailing slash), used for the OAuth redirect URI. */
  PUBLIC_URL: string;
  STALKCHAIN_BASE_URL?: string;
  LINEAR_CLIENT_ID: string;
  LINEAR_CLIENT_SECRET: string;
  /** Signing secret from the Linear OAuth app's webhook settings. */
  LINEAR_WEBHOOK_SECRET: string;
  /** 32 random bytes, base64. Encrypts each workspace's StalkChain API key at rest. */
  ENCRYPTION_KEY: string;
  /** Random string. Signs the settings-page session cookie. */
  SESSION_SECRET: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
