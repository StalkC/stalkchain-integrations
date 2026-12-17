/** The subset of the Workers KV API this backend uses (avoids a dependency on @cloudflare/workers-types). */
export interface KV {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Env {
  /** KV namespace for one-time auth codes and access/refresh token records. */
  TOKENS: KV;
  /** Client ID Canva sends to /oauth/token (pasted into Developer Portal > Auth providers). */
  OAUTH_CLIENT_ID: string;
  /** Secret: client secret Canva sends to /oauth/token. */
  OAUTH_CLIENT_SECRET: string;
  /** Secret: base64 of 32 random bytes; AES-GCM key that encrypts stored StalkChain API keys. */
  TOKEN_ENCRYPTION_KEY: string;
  /** Comma-separated redirect URLs copied from Developer Portal > Auth providers. */
  ALLOWED_REDIRECT_URIS: string;
  /** The app's origin, https://app-<appid lowercase>.canva-apps.com (CORS for /api/*). */
  CANVA_APP_ORIGIN: string;
  /** Defaults to https://data.stalkchain.com */
  STALKCHAIN_BASE_URL?: string;
}
