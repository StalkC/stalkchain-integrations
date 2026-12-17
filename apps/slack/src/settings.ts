// Per-workspace settings in the TEAM_SETTINGS KV namespace, one record per Slack team.
import { decryptSecret, encryptSecret } from './crypto';
import type { Env } from './env';

export interface TeamSettings {
  /** AES-GCM sealed StalkChain API key (see crypto.ts). */
  apiKeyEnc?: string;
  /** Last 4 characters, to show which key is connected without revealing it. */
  keyHint?: string;
  alertsChannel?: string;
  unfurls: boolean;
  feedEnabled: boolean;
  feedMinUsd?: number;
  /** Unix ms of the newest live-feed event already handled. */
  feedSince?: number;
  /** False until the first alert poll has recorded the alerts that fired before the channel was set. */
  alertsPrimed?: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

const PREFIX = 'team:';
const DEFAULTS: TeamSettings = { unfurls: true, feedEnabled: false };

export async function getSettings(env: Env, teamId: string): Promise<TeamSettings> {
  const stored = await env.TEAM_SETTINGS.get<TeamSettings>(`${PREFIX}${teamId}`, 'json');
  return { ...DEFAULTS, ...(stored ?? {}) };
}

export async function putSettings(env: Env, teamId: string, settings: TeamSettings): Promise<void> {
  await env.TEAM_SETTINGS.put(`${PREFIX}${teamId}`, JSON.stringify(settings));
}

export async function deleteTeam(env: Env, teamId: string): Promise<void> {
  await env.TEAM_SETTINGS.delete(`${PREFIX}${teamId}`);
}

export async function listTeams(env: Env): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.TEAM_SETTINGS.list({ prefix: PREFIX, cursor });
    ids.push(...page.keys.map((k) => k.name.slice(PREFIX.length)));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return ids;
}

export async function sealApiKey(env: Env, teamId: string, apiKey: string): Promise<Pick<TeamSettings, 'apiKeyEnc' | 'keyHint'>> {
  return { apiKeyEnc: await encryptSecret(env.SETTINGS_ENCRYPTION_KEY, apiKey, teamId), keyHint: `sc_…${apiKey.slice(-4)}` };
}

export async function getApiKey(env: Env, teamId: string, settings?: TeamSettings): Promise<string | undefined> {
  const s = settings ?? (await getSettings(env, teamId));
  return s.apiKeyEnc ? decryptSecret(env.SETTINGS_ENCRYPTION_KEY, s.apiKeyEnc, teamId) : undefined;
}

/** Records a dedupe key; returns false when it was already recorded. Entries expire after 30 days. */
export async function markSeen(env: Env, teamId: string, key: string): Promise<boolean> {
  const k = `seen:${teamId}:${key}`;
  if (await env.TEAM_SETTINGS.get(k)) return false;
  await env.TEAM_SETTINGS.put(k, '1', { expirationTtl: 60 * 60 * 24 * 30 });
  return true;
}
