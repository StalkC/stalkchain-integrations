import type { SlackOAuthEnv } from 'slack-cloudflare-workers';

export type Env = SlackOAuthEnv & {
  /** Slack OAuth installations (bot tokens), managed by slack-cloudflare-workers. */
  SLACK_INSTALLATIONS: KVNamespace;
  /** OAuth `state` values for the install flow. */
  SLACK_OAUTH_STATES: KVNamespace;
  /** Per-workspace settings: encrypted StalkChain key, alerts channel, dedupe markers. */
  TEAM_SETTINGS: KVNamespace;
  /** 32 random bytes, base64. Encrypts each workspace's StalkChain API key (AES-256-GCM). */
  SETTINGS_ENCRYPTION_KEY: string;
  STALKCHAIN_BASE_URL?: string;
};
