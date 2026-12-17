// Renders the HTML behind listing/screenshots from the worker's real code: the comment StalkChain
// writes on a Sentry issue (renderNote, shown in a neutral issue-activity frame), the report page an
// issue link opens, the settings page, and the alert action form built from schema.json.
// Data is example data shaped like real StalkChain answers. Run: npm run screenshots
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { enrich, type CallTool } from '../src/enrich';
import { escapeHtml, renderNote, renderReportPage, renderSettingsPage } from '../src/render';
import { DEFAULT_SETTINGS } from '../src/store';

const out = process.argv[2] ?? 'listing/screens-src';
mkdirSync(out, { recursive: true });
const logo = `file://${process.cwd()}/listing/logo-512.png`;
const NOW = Date.parse('2026-12-17T12:00:00Z');
const MINT = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr';
const WALLET = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

const answers: Record<string, unknown> = {
  stalkchain_token_onchain: {
    name: 'Moon Cat', symbol: 'MCAT', holdersTotal: 412, freezeAuthorityActive: true, mintAuthorityActive: false, createdAt: '2026-12-16T09:00:00Z',
    priceUsd: 0.0000213, marketCapUsd: 21_300, liquidityUsd: 3_900, concentration: { top10Percent: 71.2 }, risk: { score: 82, rugged: false, flags: [] },
  },
  stalkchain_token_quality: { symbol: 'MCAT', verified: false, organicVolumeShare: { '24h': 8.4 }, audit: { freezeAuthorityDisabled: false } },
  stalkchain_token_liquidity: { quoted: true, depth: [{ withinPercent: 5, sellUsd: null, sellBound: 'below' }], sells: [{ usd: 1000, priceImpactPercent: 23.5 }] },
  stalkchain_token_deployer: { deployer: 'DevW4LLetx8kq3ZyKqf5mPVnUu7wq2GJ3Yb9sTnRrX1d', tokensLaunched: 24, graduated: 0, dumpedWithin10sPct: 90, deadRatePct: 95 },
  stalkchain_wallet_funding: { wallets: [{ wallet: WALLET, firstSeen: '2026-12-17T10:12:00Z', fundedBy: 'HopWa11etQ3kq3ZyKqf5mPVnUu7wq2GJ3Yb9sTnRrX1', fundedSol: 1.5, funderKind: 'hop', reached: true }] },
};
const call: CallTool = async (tool) => ({ data: answers[tool] as Record<string, unknown>, notes: [] });

const report = await enrich(
  [
    { address: MINT, role: 'token', source: 'tag token.mint' },
    { address: WALLET, role: 'wallet', source: 'tag wallet' },
  ],
  call,
  { deployer: true, wallets: true },
  NOW,
);

/** Just enough Markdown for the note: bold, code, links, bullets. */
function md(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      let h = escapeHtml(line)
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/`(.+?)`/g, '<code>$1</code>')
        .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>')
        .replace(/^_(.+)_$/, '<i>$1</i>')
        .replace(/\b(HIGH|WARN|OK|INFO):/g, (_, l: string) => `<span class="lvl ${l}">${l}</span>`);
      if (h.startsWith('- ')) h = `<li>${h.slice(2)}</li>`;
      else if (h) h = `<p>${h}</p>`;
      return h;
    })
    .join('');
}

const FRAME = `
  *{box-sizing:border-box}
  body{margin:0;background:#f6f5f9;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#2b2233}
  .top{background:#fff;border-bottom:1px solid #e2dee6;padding:18px 40px}
  .top h1{margin:0;font-size:20px}.top .sub{color:#80708f;margin-top:4px}
  .wrap{display:grid;grid-template-columns:1fr 360px;gap:28px;padding:28px 40px}
  .panel{background:#fff;border:1px solid #e2dee6;border-radius:10px;padding:20px 24px}
  .panel h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#80708f;margin:0 0 14px}
  .note{display:flex;gap:14px}.note img{width:36px;height:36px;border-radius:8px}
  .note .who{font-weight:600}.note .who span{color:#80708f;font-weight:400}
  .note p{margin:8px 0}.note li{margin:3px 0 3px 18px}.note code{font-size:12px;background:#f1eef5;padding:1px 5px;border-radius:4px}
  .lvl{font-size:11px;font-weight:700;padding:1px 6px;border-radius:5px;margin-right:4px}
  .lvl.HIGH{background:#fde4e7;color:#c8243a}.lvl.WARN{background:#fff1d6;color:#a86200}.lvl.OK{background:#dcf5e9;color:#137a4d}.lvl.INFO{background:#ece9f1;color:#6a5d78}
  a{color:#2f5be0}
  .tag{display:flex;justify-content:space-between;border-top:1px solid #eee;padding:8px 0;font-size:13px}.tag span:last-child{font-family:ui-monospace,Menlo,monospace;font-size:12px}
  label{display:block;font-weight:600;margin:16px 0 6px}select,input{width:100%;padding:9px 10px;border:1px solid #d6d0dc;border-radius:6px;font:inherit;background:#fff}
  .muted{color:#80708f}
`;

const issuePage = `<!doctype html><html><head><meta charset="utf-8"><style>${FRAME}</style></head><body>
<div class="top"><h1>TransactionError: custom program error: 0x11 (AccountFrozen)</h1><div class="sub">swap-service · /api/swap · 37 events · first seen 2 hours ago</div></div>
<div class="wrap"><div class="panel"><h2>Activity</h2><div class="note"><img src="${logo}"><div><div class="who">StalkChain <span>commented just now</span></div>${md(renderNote(report, { reportUrl: 'https://stalkchain-sentry.workers.dev/r/example' }))}</div></div></div>
<div class="panel"><h2>Tags</h2>${[['environment', 'production'], ['handled', 'no'], ['token.mint', `${MINT.slice(0, 6)}…${MINT.slice(-4)}`], ['wallet', `${WALLET.slice(0, 6)}…${WALLET.slice(-4)}`], ['route', '/api/swap']].map(([k, v]) => `<div class="tag"><span>${k}</span><span>${v}</span></div>`).join('')}</div></div></body></html>`;

const schema = JSON.parse(readFileSync('schema.json', 'utf8'));
const action = schema.elements.find((e: { type: string }) => e.type === 'alert-rule-action');
const alertPage = `<!doctype html><html><head><meta charset="utf-8"><style>${FRAME}</style></head><body>
<div class="top"><h1>Alert rule: Swap failures in production</h1><div class="sub">When an issue is seen more than 10 times in 1 hour</div></div>
<div class="wrap"><div class="panel"><h2>Then perform these actions</h2>
<div class="note"><img src="${logo}"><div style="flex:1"><div class="who">${escapeHtml(action.title)}</div><div class="muted">${escapeHtml(action.settings.description)}</div>
<label>${escapeHtml(action.settings.required_fields[0].label)}</label><select>${action.settings.required_fields[0].options.map(([v, l]: [string, string]) => `<option ${v === 'all' ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>
<label>${escapeHtml(action.settings.optional_fields[0].label)}</label><input value="order.mint=token, buyer=wallet"></div></div></div>
<div class="panel"><h2>What it adds</h2><p>When the rule fires, StalkChain reads the Solana mints and wallets on the event and comments on the issue: token safety, liquidity, deployer history, wallet age and funding.</p><p class="muted">Runs on your own StalkChain API key.</p></div></div></body></html>`;

const pages: Record<string, string> = {
  issue: issuePage,
  report: renderReportPage(report, 'https://acme.sentry.io/issues/1117540176/', logo),
  alert: alertPage,
  settings: renderSettingsPage({ installationId: 'x', manageToken: 'y', orgSlug: 'acme', hasKey: false, settings: { ...DEFAULT_SETTINGS } }, logo),
};
for (const [name, html] of Object.entries(pages)) writeFileSync(join(out, `${name}.html`), html);
console.log(`wrote ${Object.keys(pages).length} pages to ${out}`);
