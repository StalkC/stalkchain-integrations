import type { Client } from '@notionhq/client';
import type { UpdatePageParameters } from '@notionhq/client/build/src/api-endpoints';
import { addressKind, formatUsd, tokenFacts, walletFacts } from './extract';
import { plain, text, withNotion } from './notion';
import { EVM_CHAINS, StalkChain, StalkChainError, TOOLS, type EvmChain } from './stalkchain';
import { putInstallation, unseal, type Env, type Installation } from './store';

/** Upper bound on rows refreshed per run, so one workspace can't burn a whole balance. */
export const MAX_ROWS_PER_RUN = 50;

type Props = NonNullable<UpdatePageParameters['properties']>;

interface Row {
  id: string;
  name: string;
  address: string;
  type: 'Token' | 'Wallet';
  chain: string | null;
}

export interface RefreshSummary {
  refreshed: number;
  failed: number;
  skipped: number;
  /** Set when the run stopped early (out of credits, bad key). */
  stoppedReason: string | null;
}

function toRow(page: { id: string; properties: Record<string, unknown> }): Row {
  const p = page.properties;
  const typeSel = (p.Type as { select?: { name?: string } | null } | undefined)?.select?.name;
  const chainSel = (p.Chain as { select?: { name?: string } | null } | undefined)?.select?.name ?? null;
  return {
    id: page.id,
    name: plain(p.Name),
    address: plain(p.Address),
    type: typeSel === 'Wallet' ? 'Wallet' : 'Token',
    chain: chainSel,
  };
}

async function queryRows(n: Client, dataSourceId: string, onlyTicked: boolean): Promise<Row[]> {
  const rows: Row[] = [];
  let cursor: string | undefined;
  do {
    const res = await n.dataSources.query({
      data_source_id: dataSourceId,
      start_cursor: cursor,
      page_size: 100,
      ...(onlyTicked ? { filter: { property: 'Refresh', checkbox: { equals: true } } } : {}),
    });
    for (const r of res.results) if (r.object === 'page' && 'properties' in r) rows.push(toRow(r));
    cursor = res.has_more && res.next_cursor ? res.next_cursor : undefined;
  } while (cursor && rows.length < MAX_ROWS_PER_RUN);
  return rows.slice(0, MAX_ROWS_PER_RUN);
}

const num = (n: number | null) => ({ number: n });

/** Calls StalkChain for one row and returns the Notion properties to write. */
export async function rowProperties(sc: StalkChain, row: Row): Promise<Props> {
  const now = { date: { start: new Date().toISOString() } };
  const kind = addressKind(row.address);
  if (!kind) {
    return { Status: { rich_text: text('Address is not a Solana mint or 0x address') }, Refresh: { checkbox: false }, 'Last refreshed': now };
  }

  if (row.type === 'Wallet') {
    const res = await sc.call(TOOLS.walletPortfolio.name, { wallet: row.address, minValueUsd: 1 }, TOOLS.walletPortfolio.credits);
    const w = walletFacts(res.data);
    return {
      'Portfolio value (USD)': num(w.totalUsd),
      'Top holdings': { rich_text: text(w.topHoldings.join(', ')) },
      Status: { rich_text: text(`OK${w.totalUsd !== null ? ` (${formatUsd(w.totalUsd)})` : ''}`) },
      Refresh: { checkbox: false },
      'Last refreshed': now,
    };
  }

  const args: Record<string, unknown> = { token: row.address };
  if (kind === 'evm') {
    const chain = row.chain && (EVM_CHAINS as readonly string[]).includes(row.chain) ? (row.chain as EvmChain) : 'base';
    args.chain = chain;
  }
  const res = await sc.call(TOOLS.tokenBrief.name, args, TOOLS.tokenBrief.credits);
  const f = tokenFacts(res.data);
  const props: Props = {
    'Price (USD)': num(f.priceUsd),
    'Market cap (USD)': num(f.marketCapUsd),
    Holders: num(f.holders),
    'Tracked trader holders': num(f.trackedHolders),
    'Top 10 share': num(f.top10Pct),
    'Organic score': num(f.organicScore),
    'Risk score': num(f.riskScore),
    Flags: { rich_text: text(f.flags.join(' · ')) },
    Brief: { rich_text: text(f.brief ?? '') },
    Status: { rich_text: text('OK') },
    Refresh: { checkbox: false },
    'Last refreshed': now,
  };
  if (!row.name) {
    const label = [f.symbol, f.name].filter(Boolean).join(' · ');
    if (label) props.Name = { title: text(label) };
  }
  return props;
}

/** Errors that will fail every following row too: stop the run instead of spending more calls. */
function isFatal(err: unknown): boolean {
  return (
    err instanceof StalkChainError &&
    ['unauthorized', 'out_of_credits', 'SPEND_CAP_EXCEEDED', 'http_401', 'http_402'].includes(err.code)
  );
}

/**
 * Refreshes the watchlist. `onlyTicked` = only rows whose Refresh box is ticked
 * (the on-demand path that the cron checks every 15 minutes).
 */
export async function refreshWatchlist(env: Env, inst: Installation, onlyTicked: boolean): Promise<RefreshSummary> {
  const summary: RefreshSummary = { refreshed: 0, failed: 0, skipped: 0, stoppedReason: null };
  if (!inst.watchlistDataSourceId) return { ...summary, stoppedReason: 'No watchlist yet: pick a page in settings' };
  if (!inst.stalkchainKeyEnc) return { ...summary, stoppedReason: 'No StalkChain API key saved' };
  const sc = new StalkChain(await unseal(env, inst.stalkchainKeyEnc), env.STALKCHAIN_BASE_URL);
  const dataSourceId = inst.watchlistDataSourceId;

  await withNotion(env, inst, async (n) => {
    const rows = await queryRows(n, dataSourceId, onlyTicked);
    for (const row of rows) {
      if (!row.address) {
        summary.skipped++;
        continue;
      }
      let properties: Props;
      try {
        properties = await rowProperties(sc, row);
        summary.refreshed++;
      } catch (err) {
        summary.failed++;
        const msg = err instanceof StalkChainError ? `${err.code}: ${err.message}` : String(err);
        properties = { Status: { rich_text: text(`Error: ${msg}`) }, Refresh: { checkbox: false } };
        if (isFatal(err)) summary.stoppedReason = msg;
      }
      await n.pages.update({ page_id: row.id, properties });
      if (summary.stoppedReason) break;
    }
  });

  if (!onlyTicked) {
    inst.lastFullRefresh = new Date().toISOString();
    await putInstallation(env, inst);
  }
  return summary;
}

export function fullRefreshDue(inst: Installation, now = Date.now()): boolean {
  if (!inst.refreshHours) return false;
  if (!inst.lastFullRefresh) return true;
  // 5-minute slack so an hourly interval is not skipped by cron jitter.
  return now - Date.parse(inst.lastFullRefresh) >= inst.refreshHours * 3600_000 - 5 * 60_000;
}
