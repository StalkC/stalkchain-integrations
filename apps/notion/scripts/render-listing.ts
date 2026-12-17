// Renders the HTML behind listing/screenshots: the worker's real landing and settings pages
// (from src/html.ts), plus a Notion-style view of a filled watchlist and a trader report
// (example data). Run: npm run listing:screens (bundles with esbuild, shoots with headless Chrome).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { landingPage, settingsPage } from '../src/html';
import type { Installation } from '../src/store';

const out = process.argv[2] ?? 'listing/screens-src';
mkdirSync(out, { recursive: true });
const iconUrl = new URL('../public/icon.png', `file://${process.cwd()}/scripts/`).toString();
const fix = (html: string) => html.replaceAll('src="/icon.png"', `src="${iconUrl}"`).replaceAll('href="/icon.png"', `href="${iconUrl}"`);

const inst: Installation = {
  workspaceId: 'ws',
  workspaceName: 'Trading desk',
  botId: 'b',
  notionTokenEnc: '',
  notionRefreshEnc: null,
  stalkchainKeyEnc: 'x',
  stalkchainKeyHint: 'f3a9',
  parentPageId: 'p1',
  watchlistDatabaseId: 'd1',
  watchlistDataSourceId: 's1',
  reportsDatabaseId: 'd2',
  reportsDataSourceId: 's2',
  refreshHours: 6,
  lastFullRefresh: null,
  installedAt: '',
};

// Settings pages are 720px wide: zoom them so a 1920x1080 shot stays legible.
const zoom = (html: string) => html.replace('</head>', '<style>html{zoom:1.45}</style></head>');
writeFileSync(join(out, 'landing.html'), zoom(fix(landingPage())));
writeFileSync(
  join(out, 'settings.html'),
  zoom(fix(settingsPage(inst, 'csrf', [{ id: 'p1', title: 'Crypto research' }, { id: 'p2', title: 'Watchlists' }], { ok: true, message: 'Refreshed 6 rows, 0 failed, 0 without an address.' }))),
);

const NOTION_CSS = `body{margin:0;font:14px/1.5 ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#37352f;background:#fff}
.wrap{padding:56px 96px}.crumb{color:#9b9a97;font-size:14px;margin-bottom:28px}h1{font-size:40px;margin:0 0 8px;font-weight:700}
.sub{color:#9b9a97;margin-bottom:24px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #e9e9e7;padding:7px 10px;text-align:left;white-space:nowrap}
th{color:#9b9a97;font-weight:500;background:#fff}td.n{text-align:right;font-variant-numeric:tabular-nums}.tag{border-radius:3px;padding:1px 6px;font-size:13px}
.blue{background:#d3e5ef}.purple{background:#e8deee}.gray{background:#e3e2e0}.flag{color:#d44c47}.ok{color:#448361}.cb{width:14px;height:14px;border:1.5px solid #9b9a97;border-radius:3px;display:inline-block}
.note{color:#9b9a97;font-size:12px;margin-top:16px}h2{font-size:24px;margin:32px 0 8px}li{margin:4px 0}pre{background:#f7f6f3;padding:16px;border-radius:4px;font-size:13px}
.call{background:#f1f1ef;border-radius:4px;padding:16px;display:flex;gap:10px}`;

const page = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><style>${NOTION_CSS}html{zoom:1.3}</style></head><body><div class="wrap">${body}</div></body></html>`;

type R = [string, string, string, string, string, string, string, string, string, string];
const rows: R[] = [
  ['BONK · Bonk', 'Token', 'solana', '$0.0000192', '$1.49B', '981,204', '14', '23.5%', '<span class="ok">OK</span>', 'Top 10 hold 23%'],
  ['WIF · dogwifhat', 'Token', 'solana', '$0.84', '$838M', '214,880', '9', '31.2%', '<span class="ok">OK</span>', ''],
  ['JUP · Jupiter', 'Token', 'solana', '$0.52', '$1.62B', '689,410', '11', '41.0%', '<span class="ok">OK</span>', ''],
  ['NEWCAT · New Cat', 'Token', 'solana', '$0.00041', '$412K', '1,904', '2', '68.4%', '<span class="ok">OK</span>', '<span class="flag">Mint authority live · Snipers 22%</span>'],
  ['WETH · Wrapped Ether', 'Token', 'base', '$3,412.10', '—', '—', '6', '—', '<span class="ok">OK</span>', ''],
  ['Desk wallet', 'Wallet', 'solana', '—', '—', '—', '—', '—', '<span class="ok">OK ($48.2K)</span>', 'SOL $31.0K, JUP $9.1K, BONK $4.3K'],
];

writeFileSync(
  join(out, 'watchlist.html'),
  fix(
    page(`<div class="crumb">Crypto research / StalkChain watchlist</div><h1>📈 StalkChain watchlist</h1>
<div class="sub">Filled by StalkChain every 6 hours, or when you tick Refresh.</div>
<table><tr><th>Aa Name</th><th>Type</th><th>Chain</th><th>Price (USD)</th><th>Market cap</th><th>Holders</th><th>Tracked trader holders</th><th>Top 10 share</th><th>Status</th><th>Flags / Top holdings</th><th>Refresh</th></tr>
${rows
  .map(
    (r) =>
      `<tr><td><b>${r[0]}</b></td><td><span class="tag ${r[1] === 'Token' ? 'blue' : 'purple'}">${r[1]}</span></td><td><span class="tag gray">${r[2]}</span></td>${r
        .slice(3, 8)
        .map((c) => `<td class="n">${c}</td>`)
        .join('')}<td>${r[8]}</td><td>${r[9]}</td><td><span class="cb"></span></td></tr>`,
  )
  .join('')}</table><div class="note">Example data for illustration.</div>`),
  ),
);

writeFileSync(
  join(out, 'report.html'),
  fix(
    page(`<div class="crumb">Crypto research / StalkChain trader reports</div><h1>🕵️ example_trader</h1>
<table style="width:auto"><tr><th>PnL (USD)</th><td class="n">$412,880</td></tr><tr><th>Win rate</th><td class="n">58%</td></tr><tr><th>Generated</th><td>December 17, 2026 9:00 AM</td></tr></table>
<p>StalkChain trader report for @example_trader. Public track record only; research, not financial advice.</p>
<h2>Summary</h2><p>Profitable over 30 days on a sample of 100 closed positions. Most gains come from early Solana memecoin entries held under 48 hours; losses cluster on late entries after a 5x move.</p>
<h2>Key numbers</h2><ul><li>closedPositions: 100</li><li>pnl30dUsd: 412,880</li><li>winRate: 0.58</li><li>medianHoldHours: 19</li><li>wallets: 3 verified (Solana 2, Base 1)</li></ul>
<h2>Full data</h2><pre>{ "trader": "example_trader", "window": "30d", "closedSample": 100, ... }</pre><div class="note">Example data for illustration.</div>`),
  ),
);

console.log(`wrote ${out}`);
