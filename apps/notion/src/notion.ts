import { APIErrorCode, Client, isNotionClientError } from '@notionhq/client';
import type { BlockObjectRequest, CreatePageParameters } from '@notionhq/client/build/src/api-endpoints';
import { putInstallation, seal, unseal, type Env, type Installation } from './store';

export const NOTION_VERSION = '2025-09-03';

export function notionClient(auth?: string): Client {
  // Pass fetch through a wrapper so it resolves globalThis.fetch per call (Workers, and test stubs).
  return new Client({ auth, notionVersion: NOTION_VERSION, fetch: (url, init) => fetch(url, init) });
}

/**
 * Runs `fn` with a Notion client for this installation. If Notion answers 401 and the
 * installation has a refresh token, refreshes once, stores the new tokens, and retries.
 */
export async function withNotion<T>(env: Env, inst: Installation, fn: (n: Client) => Promise<T>): Promise<T> {
  const token = await unseal(env, inst.notionTokenEnc);
  try {
    return await fn(notionClient(token));
  } catch (err) {
    if (!(isNotionClientError(err) && err.code === APIErrorCode.Unauthorized && inst.notionRefreshEnc)) throw err;
    const refreshed = await notionClient().oauth.token({
      grant_type: 'refresh_token',
      refresh_token: await unseal(env, inst.notionRefreshEnc),
      client_id: env.NOTION_CLIENT_ID,
      client_secret: env.NOTION_CLIENT_SECRET,
    });
    inst.notionTokenEnc = await seal(env, refreshed.access_token);
    if ('refresh_token' in refreshed && refreshed.refresh_token) inst.notionRefreshEnc = await seal(env, refreshed.refresh_token);
    await putInstallation(env, inst);
    return fn(notionClient(refreshed.access_token));
  }
}

// ---------- rich text ----------

const MAX_TEXT = 2000; // Notion's limit per rich_text item.

export function text(content: string, max = MAX_TEXT): { type: 'text'; text: { content: string } }[] {
  if (!content) return [];
  return [{ type: 'text', text: { content: content.length > max ? `${content.slice(0, max - 1)}…` : content } }];
}

/** Splits long text over several rich_text items (100 items max per block). */
export function longText(content: string): { type: 'text'; text: { content: string } }[] {
  const out: { type: 'text'; text: { content: string } }[] = [];
  for (let i = 0; i < content.length && out.length < 100; i += MAX_TEXT) {
    out.push({ type: 'text', text: { content: content.slice(i, i + MAX_TEXT) } });
  }
  return out;
}

export function plain(prop: unknown): string {
  const p = prop as { type?: string; title?: { plain_text: string }[]; rich_text?: { plain_text: string }[] } | undefined;
  const parts = p?.type === 'title' ? p.title : p?.type === 'rich_text' ? p.rich_text : undefined;
  return (parts ?? []).map((t) => t.plain_text).join('').trim();
}

// ---------- schemas ----------

export const WATCHLIST_TITLE = 'StalkChain watchlist';
export const REPORTS_TITLE = 'StalkChain trader reports';

export const CHAIN_OPTIONS = ['solana', 'robinhood', 'ethereum', 'base', 'bsc', 'monad', 'hyperliquid'];

export const WATCHLIST_PROPS = {
  Name: { title: {} },
  Address: { rich_text: {} },
  Type: { select: { options: [{ name: 'Token', color: 'blue' }, { name: 'Wallet', color: 'purple' }] } },
  Chain: { select: { options: CHAIN_OPTIONS.map((name) => ({ name })) } },
  Refresh: { checkbox: {} },
  'Price (USD)': { number: { format: 'dollar' } },
  'Market cap (USD)': { number: { format: 'dollar' } },
  Holders: { number: { format: 'number_with_commas' } },
  'Tracked trader holders': { number: { format: 'number' } },
  'Top 10 share': { number: { format: 'percent' } },
  'Organic score': { number: { format: 'number' } },
  'Risk score': { number: { format: 'number' } },
  Flags: { rich_text: {} },
  'Portfolio value (USD)': { number: { format: 'dollar' } },
  'Top holdings': { rich_text: {} },
  Brief: { rich_text: {} },
  Status: { rich_text: {} },
  'Last refreshed': { date: {} },
} as const;

export const REPORTS_PROPS = {
  Handle: { title: {} },
  Generate: { checkbox: {} },
  'PnL (USD)': { number: { format: 'dollar' } },
  'Win rate': { number: { format: 'percent' } },
  Status: { rich_text: {} },
  Generated: { date: {} },
} as const;

async function createDatabase(n: Client, pageId: string, title: string, emoji: string, properties: object) {
  const db = await n.databases.create({
    parent: { type: 'page_id', page_id: pageId },
    title: text(title),
    icon: { type: 'emoji', emoji: emoji as never },
    initial_data_source: { properties: properties as never },
  });
  const ds = 'data_sources' in db ? db.data_sources[0] : undefined;
  if (!ds) throw new Error(`Notion created "${title}" without a data source`);
  return { databaseId: db.id, dataSourceId: ds.id };
}

/** Creates the watchlist and trader-report databases under `pageId` unless they already exist. */
export async function ensureDatabases(env: Env, inst: Installation, pageId: string): Promise<Installation> {
  return withNotion(env, inst, async (n) => {
    if (inst.parentPageId !== pageId) {
      inst.watchlistDatabaseId = inst.watchlistDataSourceId = null;
      inst.reportsDatabaseId = inst.reportsDataSourceId = null;
    }
    inst.parentPageId = pageId;
    if (!inst.watchlistDataSourceId) {
      const w = await createDatabase(n, pageId, WATCHLIST_TITLE, '📈', WATCHLIST_PROPS);
      inst.watchlistDatabaseId = w.databaseId;
      inst.watchlistDataSourceId = w.dataSourceId;
      await n.pages.create(exampleRow(w.dataSourceId));
    }
    if (!inst.reportsDataSourceId) {
      const r = await createDatabase(n, pageId, REPORTS_TITLE, '🕵️', REPORTS_PROPS);
      inst.reportsDatabaseId = r.databaseId;
      inst.reportsDataSourceId = r.dataSourceId;
    }
    await putInstallation(env, inst);
    return inst;
  });
}

function exampleRow(dataSourceId: string): CreatePageParameters {
  return {
    parent: { type: 'data_source_id', data_source_id: dataSourceId },
    properties: {
      Name: { title: text('BONK (example: tick Refresh to fill)') },
      Address: { rich_text: text('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263') },
      Type: { select: { name: 'Token' } },
      Chain: { select: { name: 'solana' } },
    },
  };
}

/** Pages the integration can see (the user picked them in Notion's page picker). */
export async function listSharedPages(n: Client): Promise<{ id: string; title: string }[]> {
  const res = await n.search({ filter: { property: 'object', value: 'page' }, page_size: 50 });
  return res.results
    .filter((p) => p.object === 'page' && 'properties' in p && 'parent' in p && p.parent.type !== 'data_source_id')
    .map((p) => {
      const props = (p as { properties: Record<string, unknown> }).properties;
      const titleProp = Object.values(props).find((v) => (v as { type?: string }).type === 'title');
      return { id: p.id, title: plain(titleProp) || 'Untitled' };
    });
}

export type Blocks = BlockObjectRequest[];

export function heading(content: string): BlockObjectRequest {
  return { type: 'heading_2', heading_2: { rich_text: text(content) } };
}

export function paragraph(content: string): BlockObjectRequest {
  return { type: 'paragraph', paragraph: { rich_text: text(content) } };
}

export function bullet(content: string): BlockObjectRequest {
  return { type: 'bulleted_list_item', bulleted_list_item: { rich_text: text(content) } };
}

export function code(content: string): BlockObjectRequest {
  return { type: 'code', code: { language: 'json', rich_text: longText(content) } };
}
