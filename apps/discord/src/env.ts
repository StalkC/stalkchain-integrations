export interface Env {
  /** Public, from the Developer Portal. Builds the install link. */
  DISCORD_APPLICATION_ID: string;
  /** Public, from the Developer Portal. Verifies that requests come from Discord (Ed25519, hex). */
  DISCORD_PUBLIC_KEY: string;
  /** One encrypted StalkChain API key per server or user (see keys.ts). */
  STALKCHAIN_KEYS: KVNamespace;
  /** 32 random bytes, base64. Encrypts stored API keys and connect links (AES-256-GCM). */
  SETTINGS_ENCRYPTION_KEY: string;
  STALKCHAIN_BASE_URL?: string;
  /** Overridden only by scripts/e2e.mjs, which runs a local stand-in for Discord. */
  DISCORD_API_BASE?: string;
}
