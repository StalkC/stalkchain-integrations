export interface Env {
  STORE: KVNamespace;
  /** Public origin of this worker, no trailing slash. */
  APP_ORIGIN: string;
  STALKCHAIN_BASE_URL?: string;
  ASANA_CLIENT_ID: string;
  /** Asana OAuth client secret: also the HMAC key Asana signs app component requests with. */
  ASANA_CLIENT_SECRET: string;
  /** base64 of 32 random bytes; encrypts StalkChain keys and Asana tokens at rest in KV. */
  ENCRYPTION_KEY: string;
}

export const ASANA_ORIGIN = 'https://app.asana.com';
