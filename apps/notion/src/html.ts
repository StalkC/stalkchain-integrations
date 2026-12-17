import { MAX_ROWS_PER_RUN } from './watchlist';
import { TOOLS } from './stalkchain';
import type { Installation } from './store';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

const CSS = `
:root{color-scheme:light dark;--fg:#191919;--muted:#6b6b6b;--bg:#fff;--card:#f7f7f5;--line:#e6e6e3;--accent:#2f6fde;--ok:#1f7a4d;--err:#c0392b}
@media (prefers-color-scheme:dark){:root{--fg:#ececec;--muted:#9b9b9b;--bg:#191919;--card:#232323;--line:#333;--accent:#5b8ff0}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Helvetica,Arial,sans-serif;color:var(--fg);background:var(--bg)}
main{max-width:720px;margin:0 auto;padding:40px 20px 64px}header{display:flex;align-items:center;gap:12px;margin-bottom:28px}
header img{width:40px;height:40px;border-radius:9px}h1{font-size:22px;margin:0}h2{font-size:16px;margin:0 0 6px}
.sub{color:var(--muted);margin:2px 0 0;font-size:14px}section{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px 20px;margin:14px 0}
label{display:block;font-weight:600;font-size:13px;margin:10px 0 4px}input,select{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:7px;background:var(--bg);color:var(--fg);font:inherit}
button,.btn{display:inline-block;margin-top:12px;padding:9px 16px;border:0;border-radius:7px;background:var(--accent);color:#fff;font:600 14px/1.2 inherit;cursor:pointer;text-decoration:none}
button.secondary{background:transparent;color:var(--fg);border:1px solid var(--line)}button.danger{background:transparent;color:var(--err);border:1px solid var(--line)}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.muted{color:var(--muted);font-size:13px}.pill{display:inline-block;padding:2px 8px;border-radius:99px;font-size:12px;background:var(--line)}
.flash{padding:10px 14px;border-radius:8px;margin:14px 0;border:1px solid var(--line)}.flash.ok{color:var(--ok)}.flash.err{color:var(--err)}
a{color:var(--accent)}code{font-size:13px}ol{padding-left:20px}li{margin:4px 0}
`;

export function layout(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel="icon" href="/icon.png"><style>${CSS}</style></head><body><main>
<header><img src="/icon.png" alt=""><div><h1>StalkChain for Notion</h1><p class="sub">Live token, wallet and trader data in your Notion workspace</p></div></header>
${body}
<p class="muted" style="margin-top:32px">Research data, not financial advice. <a href="https://data.stalkchain.com/privacy">Privacy</a> · <a href="https://data.stalkchain.com/terms">Terms</a> · <a href="mailto:support@stalkchain.com">support@stalkchain.com</a></p>
</main></body></html>`;
}

export function landingPage(): string {
  return layout(
    'StalkChain for Notion',
    `<section><h2>What it does</h2><ol>
<li>Creates a <b>StalkChain watchlist</b> database in a page you share. Add a token mint or wallet address per row.</li>
<li>Fills each row with price, market cap, total holders, tracked-trader holders, top-10 share, organic score, risk flags and a short brief, on a schedule or when you tick <b>Refresh</b>.</li>
<li>Creates a <b>StalkChain trader reports</b> database: type a trader handle, tick <b>Generate</b>, and a full report page is written.</li></ol>
<p class="muted">Uses your own StalkChain API key (from <a href="https://data.stalkchain.com/dashboard">data.stalkchain.com/dashboard</a>), billed to your plan.</p>
<a class="btn" href="/oauth/start">Add to Notion</a></section>`,
  );
}

export function messagePage(title: string, message: string, ok = false): string {
  return layout(title, `<div class="flash ${ok ? 'ok' : 'err'}">${esc(message)}</div><p><a href="/">Back</a></p>`);
}

const notionUrl = (id: string) => `https://www.notion.so/${id.replace(/-/g, '')}`;

export function settingsPage(
  inst: Installation,
  csrf: string,
  pages: { id: string; title: string }[],
  flash?: { ok: boolean; message: string },
): string {
  const hidden = `<input type="hidden" name="csrf" value="${esc(csrf)}">`;
  const keyState = inst.stalkchainKeyHint
    ? `<span class="pill">Saved · ends in ${esc(inst.stalkchainKeyHint)}</span>`
    : '<span class="pill">Not set</span>';
  const pageOptions = pages
    .map((p) => `<option value="${esc(p.id)}"${p.id === inst.parentPageId ? ' selected' : ''}>${esc(p.title)}</option>`)
    .join('');
  const dbLinks = inst.watchlistDatabaseId
    ? `<p class="row"><a href="${notionUrl(inst.watchlistDatabaseId)}" target="_blank" rel="noopener">Open watchlist</a>${
        inst.reportsDatabaseId ? `<a href="${notionUrl(inst.reportsDatabaseId)}" target="_blank" rel="noopener">Open trader reports</a>` : ''
      }</p>`
    : '';
  const interval = (h: number, label: string) => `<option value="${h}"${inst.refreshHours === h ? ' selected' : ''}>${label}</option>`;
  const ready = !!(inst.stalkchainKeyEnc && inst.watchlistDataSourceId);

  return layout(
    'StalkChain for Notion · Settings',
    `${flash ? `<div class="flash ${flash.ok ? 'ok' : 'err'}">${esc(flash.message)}</div>` : ''}
<p class="muted">Connected to Notion workspace <b>${esc(inst.workspaceName ?? inst.workspaceId)}</b>.</p>

<section><h2>1. StalkChain API key ${keyState}</h2>
<p class="muted">Create a key at <a href="https://data.stalkchain.com/dashboard" target="_blank" rel="noopener">data.stalkchain.com/dashboard</a>. It is checked, then stored encrypted for this workspace only.</p>
<form method="post" action="/settings/key">${hidden}<label for="key">API key</label>
<input id="key" name="key" type="password" autocomplete="off" placeholder="sc_..." required><button type="submit">Save key</button></form></section>

<section><h2>2. Where to put the databases</h2>
${
  pages.length
    ? `<form method="post" action="/settings/page">${hidden}<label for="page">Page shared with StalkChain</label>
<select id="page" name="page">${pageOptions}</select><button type="submit">${inst.watchlistDatabaseId ? 'Use this page' : 'Create databases'}</button></form>`
    : '<p class="muted">No pages shared yet. In Notion, open a page, click ••• → Connections → StalkChain, then reload this page.</p>'
}
${dbLinks}</section>

<section><h2>3. Refresh</h2>
<p class="muted">Each token row is one due-diligence brief (${TOOLS.tokenBrief.credits} credits), each wallet row one portfolio lookup (${TOOLS.walletPortfolio.credits} credits). At most ${MAX_ROWS_PER_RUN} rows per run. Ticking <b>Refresh</b> on a row refreshes just that row within 15 minutes.</p>
<form method="post" action="/settings/schedule">${hidden}<label for="hours">Refresh the whole watchlist</label>
<select id="hours" name="hours">${interval(0, 'Only on demand')}${interval(1, 'Every hour')}${interval(6, 'Every 6 hours')}${interval(24, 'Every day')}</select>
<div class="row"><button type="submit">Save schedule</button></div></form>
<form method="post" action="/settings/refresh">${hidden}<button type="submit" class="secondary"${ready ? '' : ' disabled'}>Refresh all rows now</button></form></section>

<section><h2>Trader report</h2>
<p class="muted">Writes a report page (PnL, win rate, holdings, recent positions) for a tracked trader: ${TOOLS.traderReport.credits} credits. You can also add a row in the trader reports database and tick <b>Generate</b>.</p>
<form method="post" action="/settings/report">${hidden}<label for="handle">Trader handle or userId</label>
<input id="handle" name="handle" placeholder="@handle" required><button type="submit"${ready || inst.reportsDataSourceId ? '' : ' disabled'}>Write report</button></form></section>

<section><h2>Disconnect</h2><p class="muted">Deletes your key and settings from StalkChain and revokes Notion access. Your Notion pages stay.</p>
<form method="post" action="/settings/disconnect">${hidden}<button type="submit" class="danger">Disconnect</button></form></section>`,
  );
}
