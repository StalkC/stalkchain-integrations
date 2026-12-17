import { decrypt, encrypt } from './crypto';
import type { Env } from './env';

export interface FeedSettings {
  /** Poll stalkchain_fomo_alerts every 5 minutes (125 credits per poll). Off by default. */
  enabled: boolean;
  type?: string;
  chain?: string;
  trader?: string;
  minUsd?: number;
}

/** One Linear workspace that installed the app. Stored under `org:<organizationId>`. */
export interface OrgRecord {
  orgId: string;
  orgName: string;
  accessToken: string;
  refreshToken: string;
  /** Access token expiry, ms since epoch. */
  expiresAt: number;
  /** Linear user id of the app actor: events it causes are ignored to avoid loops. */
  appUserId: string;
  /** The workspace's own StalkChain API key, AES-GCM encrypted. */
  stalkchainKeyEnc?: string;
  keyHint?: string;
  /** Only alerts that fire after the key was connected become issues. */
  alertsSince?: string;
  teamId?: string;
  teamName?: string;
  labelId?: string;
  enrich: boolean;
  feed: FeedSettings;
  /** ISO time of the newest feed item seen. */
  feedCursor?: string;
  /** Bearer token for POST /alerts/<orgId> (custom forwarders). */
  ingestToken: string;
  needsReauth?: boolean;
  installedAt: string;
}

const ORG = 'org:';
const SEEN_TTL = 60 * 60 * 24 * 90;

export class Store {
  constructor(private readonly env: Env) {}

  private get kv(): KVNamespace {
    return this.env.STORE;
  }

  async getOrg(orgId: string): Promise<OrgRecord | null> {
    return this.kv.get<OrgRecord>(ORG + orgId, 'json');
  }

  async putOrg(org: OrgRecord): Promise<void> {
    await this.kv.put(ORG + org.orgId, JSON.stringify(org));
  }

  async deleteOrg(orgId: string): Promise<void> {
    await this.kv.delete(ORG + orgId);
  }

  async listOrgIds(): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.kv.list({ prefix: ORG, cursor });
      ids.push(...page.keys.map((k) => k.name.slice(ORG.length)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return ids;
  }

  async setStalkchainKey(org: OrgRecord, apiKey: string): Promise<void> {
    org.stalkchainKeyEnc = await encrypt(apiKey, this.env.ENCRYPTION_KEY);
    org.keyHint = apiKey.slice(-4);
  }

  async stalkchainKey(org: OrgRecord): Promise<string | null> {
    return org.stalkchainKeyEnc ? decrypt(org.stalkchainKeyEnc, this.env.ENCRYPTION_KEY) : null;
  }

  /** Dedupe marks (alert ids, feed event ids, enriched issue+entity pairs, webhook deliveries). */
  async seen(key: string): Promise<boolean> {
    return (await this.kv.get(`seen:${key}`)) !== null;
  }

  async markSeen(key: string, ttlSeconds = SEEN_TTL): Promise<void> {
    await this.kv.put(`seen:${key}`, '1', { expirationTtl: ttlSeconds });
  }

  async putState(state: string): Promise<void> {
    await this.kv.put(`state:${state}`, '1', { expirationTtl: 600 });
  }

  /** OAuth state is single-use. */
  async takeState(state: string): Promise<boolean> {
    const key = `state:${state}`;
    if ((await this.kv.get(key)) === null) return false;
    await this.kv.delete(key);
    return true;
  }
}
