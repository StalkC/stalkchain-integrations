// Renders listing screenshots from the app's real response builders (widget, typeahead, rule form,
// rule comment) using sample data. Usage:
//   CHROME_BIN=/path/to/chrome npm run screenshots
// Chrome runs headless (never on screen).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { typeaheadItems } from '../src/components';
import type { Env } from '../src/env';
import { escapeHtml } from '../src/html';
import { type Research, toComment, toWidget } from '../src/research';
import { handleRuleMetadata } from '../src/rules';

const ORIGIN = 'https://stalkchain-asana.stalkchain.workers.dev';
const ICON = 'https://stalkchain.com/favicon-32x32.png';
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const EVM = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const OUT = join(import.meta.dirname, '..', 'listing', 'screenshots');
const chrome = process.env.CHROME_BIN;
if (!chrome) throw new Error('Set CHROME_BIN to a Chrome or chrome-headless-shell binary');

// Illustrative sample values (not live market data).
const token: Research = {
  kind: 'token',
  resource: { kind: 'token', chain: 'solana', address: MINT },
  name: 'Bonk',
  symbol: 'BONK',
  priceUsd: 0.0000213,
  change24hPct: 4.2,
  marketCapUsd: 1_650_000_000,
  holders: 980_123,
  trackedHolders: 14,
  trackedValueUsd: 48_200,
  safety: { label: 'Authorities revoked', color: 'green' },
  fetchedAt: '2026-12-17T14:05:00.000Z',
};
const trader: Research = {
  kind: 'trader',
  resource: { kind: 'trader', handle: 'sample_trader' },
  displayName: 'Sample Trader',
  pnlUsd: 182_400,
  winRatePct: 61.5,
  wallets: 3,
  closedPositions: 100,
  fetchedAt: '2026-12-17T14:05:00.000Z',
};

const PILL: Record<string, string> = { green: '#1f9d55', red: '#d64545', orange: '#e8833a', yellow: '#d9a400', 'cool-gray': '#7d8496', none: '#5b6270' };

const CSS = `
* { box-sizing: border-box; }
body { margin: 0; width: 1440px; height: 900px; font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: linear-gradient(135deg, #0b0d12 0%, #111827 100%); color: #e8eaf0; display: flex; }
.copy { width: 520px; padding: 96px 56px; }
.copy .brand { display: flex; gap: 12px; align-items: center; font-weight: 700; font-size: 18px; margin-bottom: 40px; }
.copy .brand img { width: 36px; height: 36px; border-radius: 8px; }
.copy h1 { font-size: 40px; line-height: 1.15; margin: 0 0 20px; letter-spacing: -0.02em; }
.copy p { color: #a8aec0; font-size: 18px; margin: 0; }
.stage { flex: 1; padding: 72px 72px 72px 0; display: flex; align-items: center; }
.pane { width: 100%; background: #fff; color: #1e1f21; border-radius: 14px; box-shadow: 0 30px 80px rgba(0,0,0,.45); padding: 32px 36px; }
.pane h2 { margin: 0 0 6px; font-size: 22px; }
.meta { color: #6d6e6f; font-size: 13px; margin-bottom: 22px; }
.label { color: #6d6e6f; font-size: 13px; margin: 18px 0 8px; }
.widget { border: 1px solid #e0e0e0; border-radius: 10px; padding: 18px 20px; }
.wtitle { font-weight: 700; font-size: 17px; }
.wsub { display: flex; gap: 6px; align-items: center; color: #6d6e6f; font-size: 13px; margin: 4px 0 16px; }
.wsub img { width: 14px; height: 14px; }
.fields { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 24px; }
.fname { color: #6d6e6f; font-size: 12px; }
.ftext { font-weight: 600; }
.pill { display: inline-block; color: #fff; border-radius: 999px; padding: 1px 10px; font-size: 13px; font-weight: 600; }
.footer { margin-top: 16px; padding-top: 12px; border-top: 1px solid #eee; color: #6d6e6f; font-size: 12px; }
.input { border: 2px solid #4573d2; border-radius: 8px; padding: 10px 12px; font-family: ui-monospace, Menlo, monospace; font-size: 14px; }
.dropdown { border: 1px solid #e0e0e0; border-radius: 8px; margin-top: 6px; box-shadow: 0 10px 24px rgba(0,0,0,.1); }
.item { display: flex; gap: 10px; padding: 10px 12px; border-bottom: 1px solid #f2f2f2; }
.item img { width: 18px; height: 18px; margin-top: 2px; }
.item .t { font-weight: 600; } .item .s { color: #6d6e6f; font-size: 13px; }
.header { color: #6d6e6f; font-size: 12px; padding: 8px 12px; border-bottom: 1px solid #f2f2f2; }
.field { margin-bottom: 16px; } .field .n { font-weight: 600; font-size: 14px; margin-bottom: 6px; }
.box { border: 1px solid #cfcbcb; border-radius: 6px; padding: 9px 12px; color: #6d6e6f; }
.static { color: #424244; margin-bottom: 18px; }
.btn { display: inline-block; background: #4573d2; color: #fff; border-radius: 6px; padding: 8px 16px; font-weight: 600; }
.comment { display: flex; gap: 12px; } .avatar { width: 32px; height: 32px; border-radius: 50%; background: #0b0d12 url(${ICON}) center/20px no-repeat; flex: none; }
.ctext { white-space: pre-wrap; font-size: 14px; background: #f6f8f9; border-radius: 8px; padding: 12px 14px; flex: 1; }
`;

function shell(headline: string, sub: string, pane: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<div class="copy"><div class="brand"><img src="${ICON}" alt="">StalkChain for Asana</div><h1>${headline}</h1><p>${sub}</p></div>
<div class="stage"><div class="pane">${pane}</div></div></body></html>`;
}

function widgetHtml(r: Research): string {
  const w = toWidget(r, ICON).metadata;
  const fields = w.fields
    .map((f) => `<div><div class="fname">${escapeHtml(f.name)}</div>${f.type === 'pill' ? `<span class="pill" style="background:${PILL[f.color]}">${escapeHtml(f.text)}</span>` : `<div class="ftext">${escapeHtml(f.text)}</div>`}</div>`)
    .join('');
  return `<div class="widget"><div class="wtitle">${escapeHtml(w.title)}</div><div class="wsub"><img src="${ICON}" alt="">${escapeHtml(w.subtitle)} · Open in StalkChain</div><div class="fields">${fields}</div><div class="footer">Updated just now</div></div>`;
}

const env = { APP_ORIGIN: ORIGIN } as Env;
const ruleForm = (await (await handleRuleMetadata({ ...env, STORE: { get: async () => null } } as unknown as Env, 'research', {})).json()) as {
  metadata: { title: string; fields: { id: string; type: string; name: string; placeholder?: string; options?: { label: string }[]; value?: unknown }[] };
};
const ta = typeaheadItems(EVM, ORIGIN);

const pages: Record<string, string> = {
  '1-token-widget': shell(
    'Live token data on every task',
    'Attach a token to a task and see price, market cap, holders, safety and how many tracked traders hold it. Refreshed each time the task opens.',
    `<h2>Research BONK before the listing call</h2><div class="meta">Due Fri · Research board</div><div class="label">Attachments</div>${widgetHtml(token)}`,
  ),
  '2-trader-widget': shell(
    'Know the trader before you follow',
    'Attach a trader @handle to see realized PnL, win rate and linked wallets from StalkChain.',
    `<h2>Review @sample_trader for the watchlist</h2><div class="meta">Assigned to you · Trader reviews</div><div class="label">Attachments</div>${widgetHtml(trader)}`,
  ),
  '3-lookup': shell(
    'Paste an address, pick the chain',
    'Solana mints, EVM contracts on six chains and trader handles. The lookup never spends credits.',
    `<h2>Add StalkChain research</h2><div class="meta">Lookup</div><div class="input">${EVM}</div><div class="dropdown"><div class="header">${escapeHtml(ta.header ?? '')}</div>${ta.items
      .slice(0, 5)
      .map((i) => `<div class="item"><img src="${ICON}" alt=""><div><div class="t">${escapeHtml(i.title)}</div><div class="s">${escapeHtml(i.subtitle)}</div></div></div>`)
      .join('')}</div>`,
  ),
  '4-rule-action': shell(
    'Research every new task automatically',
    'Add the "Add StalkChain research to task" action to any rule. It finds the token or @handle in the task and posts the numbers.',
    `<h2>${escapeHtml(ruleForm.metadata.title)}</h2><div class="meta">Rule action</div>${ruleForm.metadata.fields
      .map((f) =>
        f.type === 'static_text'
          ? `<div class="static">${escapeHtml(f.name)}</div>`
          : f.type === 'checkbox'
            ? `<div class="field"><div class="n">${escapeHtml(f.name)}</div>☑ ${escapeHtml(f.options?.[0]?.label ?? '')}</div>`
            : `<div class="field"><div class="n">${escapeHtml(f.name)}</div><div class="box">${escapeHtml(f.type === 'dropdown' ? 'Ethereum ▾' : (f.placeholder ?? ''))}</div></div>`,
      )
      .join('')}<span class="btn">Save rule</span>`,
  ),
  '5-rule-comment': shell(
    'Research lands as a comment',
    'Each run posts a short, sourced summary on the task, and can attach the live widget too.',
    `<h2>New listing: BONK</h2><div class="meta">Comments</div><div class="comment"><div class="avatar"></div><div class="ctext">${escapeHtml(toComment(token))}</div></div>`,
  ),
};

mkdirSync(OUT, { recursive: true });
const work = join(process.env.TMPDIR ?? tmpdir(), `asana-listing-${Date.now()}`);
mkdirSync(work, { recursive: true });
for (const [name, page] of Object.entries(pages)) {
  const file = join(work, `${name}.html`);
  writeFileSync(file, page);
  execFileSync(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', '--window-size=1440,900', `--screenshot=${join(OUT, `${name}.png`)}`, `file://${file}`], {
    stdio: 'ignore',
  });
  console.log(`listing/screenshots/${name}.png`);
}
