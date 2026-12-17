import type { Client } from '@notionhq/client';
import { pickNumber, pickString } from './extract';
import { bullet, code, heading, paragraph, plain, text, withNotion, type Blocks } from './notion';
import { StalkChain, StalkChainError, TOOLS } from './stalkchain';
import { unseal, type Env, type Installation } from './store';

/** Handles are typed with or without "@". */
export function normaliseHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

function fmt(v: unknown): string {
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return String(v);
}

/** Top-level scalar facts of the report, as bullets (at most 25). */
export function factBullets(data: unknown): string[] {
  const out: string[] = [];
  const visit = (obj: unknown, prefix: string, depth: number) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || depth > 2) return;
    for (const [k, v] of Object.entries(obj)) {
      if (out.length >= 25) return;
      if (v === null || v === undefined || k === 'markdown') continue;
      if (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 120)) out.push(`${prefix}${k}: ${fmt(v)}`);
      else if (typeof v === 'object' && !Array.isArray(v)) visit(v, `${prefix}${k}.`, depth + 1);
    }
  };
  visit(data, '', 0);
  return out;
}

export function reportBlocks(handle: string, data: unknown, generatedAt: string): Blocks {
  const blocks: Blocks = [
    paragraph(`StalkChain trader report for @${handle}, generated ${generatedAt}. Public track record only; research, not financial advice.`),
  ];
  const brief = pickString(data, ['markdown', 'summary']);
  if (brief) {
    blocks.push(heading('Summary'));
    for (const para of brief.split(/\n{2,}/).slice(0, 30)) blocks.push(paragraph(para));
  }
  const facts = factBullets(data);
  if (facts.length) {
    blocks.push(heading('Key numbers'));
    blocks.push(...facts.map(bullet));
  }
  blocks.push(heading('Full data'));
  blocks.push(code(JSON.stringify(data, null, 2)));
  return blocks.slice(0, 100); // Notion accepts at most 100 blocks per request.
}

/** Fetches the report and writes it into `pageId` (a row of the trader-reports database). */
async function writeReport(n: Client, sc: StalkChain, pageId: string, handle: string): Promise<void> {
  try {
    const res = await sc.call(TOOLS.traderReport.name, { trader: handle }, TOOLS.traderReport.credits);
    const generatedAt = new Date().toISOString();
    await n.blocks.children.append({ block_id: pageId, children: reportBlocks(handle, res.data, generatedAt) });
    let winRate = pickNumber(res.data, ['winRate', 'win_rate', 'winRatePct']);
    if (winRate !== null && winRate > 1) winRate = winRate / 100;
    await n.pages.update({
      page_id: pageId,
      properties: {
        'PnL (USD)': { number: pickNumber(res.data, ['pnlUsd', 'totalPnlUsd', 'realizedPnlUsd', 'pnl']) },
        'Win rate': { number: winRate },
        Status: { rich_text: text('OK') },
        Generated: { date: { start: generatedAt } },
        Generate: { checkbox: false },
      },
    });
  } catch (err) {
    const msg = err instanceof StalkChainError ? `${err.code}: ${err.message}` : String(err);
    await n.pages.update({ page_id: pageId, properties: { Status: { rich_text: text(`Error: ${msg}`) }, Generate: { checkbox: false } } });
    throw err;
  }
}

function requireReady(inst: Installation): { reportsDataSourceId: string; key: string } {
  if (!inst.reportsDataSourceId) throw new Error('No trader-reports database yet: pick a page in settings');
  if (!inst.stalkchainKeyEnc) throw new Error('No StalkChain API key saved');
  return { reportsDataSourceId: inst.reportsDataSourceId, key: inst.stalkchainKeyEnc };
}

/** Settings-page path: adds a row for `handle` and fills it. Returns the new page's URL. */
export async function createTraderReport(env: Env, inst: Installation, rawHandle: string): Promise<string> {
  const handle = normaliseHandle(rawHandle);
  if (!/^[\w.-]{1,64}$/.test(handle)) throw new Error('Enter a trader handle or userId');
  const { reportsDataSourceId, key } = requireReady(inst);
  const sc = new StalkChain(await unseal(env, key), env.STALKCHAIN_BASE_URL);
  return withNotion(env, inst, async (n) => {
    const page = await n.pages.create({
      parent: { type: 'data_source_id', data_source_id: reportsDataSourceId },
      properties: { Handle: { title: text(handle) } },
    });
    await writeReport(n, sc, page.id, handle);
    return 'url' in page ? page.url : `https://www.notion.so/${page.id.replace(/-/g, '')}`;
  });
}

/** Cron path: fills every row whose "Generate" box is ticked (at most 10 per run). */
export async function processReportRequests(env: Env, inst: Installation): Promise<number> {
  if (!inst.reportsDataSourceId || !inst.stalkchainKeyEnc) return 0;
  const { reportsDataSourceId, key } = requireReady(inst);
  const sc = new StalkChain(await unseal(env, key), env.STALKCHAIN_BASE_URL);
  return withNotion(env, inst, async (n) => {
    const res = await n.dataSources.query({
      data_source_id: reportsDataSourceId,
      filter: { property: 'Generate', checkbox: { equals: true } },
      page_size: 10,
    });
    let done = 0;
    for (const page of res.results) {
      if (page.object !== 'page' || !('properties' in page)) continue;
      const handle = normaliseHandle(plain(page.properties.Handle));
      if (!handle) continue;
      try {
        await writeReport(n, sc, page.id, handle);
        done++;
      } catch {
        // Already written to the row's Status; carry on with the next request.
      }
    }
    return done;
  });
}
