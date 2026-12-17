import { decrypt, encrypt, randomToken } from './crypto';

export interface Env {
  INSTALLS: KVNamespace;
  NOTION_CLIENT_ID: string;
  NOTION_CLIENT_SECRET: string;
  ENCRYPTION_KEY: string;
  PUBLIC_URL: string;
  STALKCHAIN_BASE_URL?: string;
}

/** One record per Notion workspace (KV key `ws:<workspace_id>`). Secrets are stored encrypted. */
export interface Installation {
  workspaceId: string;
  workspaceName: string | null;
  botId: string;
  notionTokenEnc: string;
  notionRefreshEnc: string | null;
  stalkchainKeyEnc: string | null;
  /** Last 4 characters of the key, shown on the settings page. */
  stalkchainKeyHint: string | null;
  /** Page the user picked (or the duplicated template) that holds the two databases. */
  parentPageId: string | null;
  watchlistDatabaseId: string | null;
  watchlistDataSourceId: string | null;
  reportsDatabaseId: string | null;
  reportsDataSourceId: string | null;
  /** Full watchlist refresh interval in hours; 0 = only on demand. */
  refreshHours: 0 | 1 | 6 | 24;
  lastFullRefresh: string | null;
  installedAt: string;
}

export interface Session {
  workspaceId: string;
  csrf: string;
}

const WS = 'ws:';
const SESSION_TTL = 60 * 60;
const STATE_TTL = 10 * 60;

export async function getInstallation(env: Env, workspaceId: string): Promise<Installation | null> {
  return env.INSTALLS.get<Installation>(WS + workspaceId, 'json');
}

export async function putInstallation(env: Env, inst: Installation): Promise<void> {
  await env.INSTALLS.put(WS + inst.workspaceId, JSON.stringify(inst));
}

export async function deleteInstallation(env: Env, workspaceId: string): Promise<void> {
  await env.INSTALLS.delete(WS + workspaceId);
}

export async function listWorkspaceIds(env: Env): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.INSTALLS.list({ prefix: WS, cursor });
    ids.push(...page.keys.map((k) => k.name.slice(WS.length)));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return ids;
}

export const seal = (env: Env, value: string) => encrypt(env.ENCRYPTION_KEY, value);
export const unseal = (env: Env, sealed: string) => decrypt(env.ENCRYPTION_KEY, sealed);

export async function createSession(env: Env, workspaceId: string): Promise<string> {
  const id = randomToken();
  const session: Session = { workspaceId, csrf: randomToken() };
  await env.INSTALLS.put(`session:${id}`, JSON.stringify(session), { expirationTtl: SESSION_TTL });
  return id;
}

export function getSession(env: Env, id: string): Promise<Session | null> {
  return env.INSTALLS.get<Session>(`session:${id}`, 'json');
}

export async function createOAuthState(env: Env): Promise<string> {
  const state = randomToken();
  await env.INSTALLS.put(`state:${state}`, '1', { expirationTtl: STATE_TTL });
  return state;
}

/** One-time use: returns true and deletes the state if it was issued by us. */
export async function consumeOAuthState(env: Env, state: string): Promise<boolean> {
  const key = `state:${state}`;
  const found = await env.INSTALLS.get(key);
  if (!found) return false;
  await env.INSTALLS.delete(key);
  return true;
}
