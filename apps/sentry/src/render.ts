// What users see: the Markdown comment on a Sentry issue, the report page, and the setup/settings pages.

import type { Finding, Level, Report } from './enrich';
import type { Settings } from './store';

const LABEL: Record<Level, string> = { high: 'HIGH', medium: 'WARN', ok: 'OK', info: 'INFO' };

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const solscan = (a: string, kind: 'token' | 'account') => `https://solscan.io/${kind}/${a}`;

function headline(f: Finding): string {
  if (f.kind === 'wallet') return `Wallet \`${f.address}\``;
  const name = f.symbol ? `$${f.symbol}${f.name && f.name !== f.symbol ? ` (${f.name})` : ''}` : 'Token';
  return `${name} \`${f.address}\``;
}

/** One-line verdict for the issue-link title and summaries. */
export function verdict(report: Report): string {
  if (report.blocking) return 'StalkChain check could not run';
  const high = report.findings.flatMap((f) => f.signals).filter((s) => s.level === 'high').length;
  const medium = report.findings.flatMap((f) => f.signals).filter((s) => s.level === 'medium').length;
  if (high) return `${high} red flag${high === 1 ? '' : 's'}`;
  if (medium) return `${medium} warning${medium === 1 ? '' : 's'}`;
  return 'no red flags';
}

export function renderNote(report: Report, opts: { reportUrl?: string; settingsHint?: string } = {}): string {
  const lines: string[] = [];
  lines.push(`**StalkChain on-chain context** (${verdict(report)})`);
  if (report.blocking) {
    lines.push('', `StalkChain refused the check: ${report.blocking}`);
    if (opts.settingsHint) lines.push('', opts.settingsHint);
    return lines.join('\n');
  }
  if (!report.findings.length) lines.push('', 'No address was checked: the addresses found are not known tokens and wallet checks are off in your StalkChain settings.');
  for (const f of report.findings) {
    lines.push('', `**${headline(f)}** — found in ${f.source}`);
    for (const s of f.signals) lines.push(`- ${LABEL[s.level]}: ${s.text}`);
    if (f.facts.length) lines.push(`- ${f.facts.map(([k, v]) => `${k}: ${v}`).join(' · ')}`);
    for (const e of f.errors) lines.push(`- Not checked: ${e}`);
    lines.push(`- [Solscan](${solscan(f.address, f.kind === 'token' ? 'token' : 'account')})`);
  }
  if (opts.reportUrl) lines.push('', `[Full StalkChain report](${opts.reportUrl})`);
  lines.push('', '_Read-only research from StalkChain Data (data.stalkchain.com), charged to your own API key. Not financial advice._');
  return lines.join('\n');
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const STYLE = `
  :root { color-scheme: light dark; --bg:#0b0d12; --card:#141821; --line:#252b38; --fg:#e8ebf2; --muted:#9aa3b5; --accent:#2f5be0; --high:#ff5a6a; --warn:#ffb547; --ok:#3ecf8e; }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:var(--bg); color:var(--fg); }
  main { max-width: 760px; margin: 0 auto; padding: 32px 20px 64px; }
  header { display:flex; align-items:center; gap:12px; margin-bottom: 24px; }
  header img { width:36px; height:36px; border-radius:8px; }
  h1 { font-size: 22px; margin: 0; }
  h2 { font-size: 17px; margin: 0 0 8px; word-break: break-all; }
  .muted { color: var(--muted); }
  .card { background: var(--card); border:1px solid var(--line); border-radius: 12px; padding: 18px 20px; margin: 14px 0; }
  .sig { display:flex; gap:10px; margin: 6px 0; }
  .tag { flex: none; font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px; height: fit-content; margin-top: 2px; }
  .high { background: color-mix(in srgb, var(--high) 20%, transparent); color: var(--high); }
  .medium { background: color-mix(in srgb, var(--warn) 20%, transparent); color: var(--warn); }
  .ok { background: color-mix(in srgb, var(--ok) 20%, transparent); color: var(--ok); }
  .info { background: color-mix(in srgb, var(--muted) 20%, transparent); color: var(--muted); }
  table { width:100%; border-collapse: collapse; margin-top: 10px; font-size: 14px; }
  td { padding: 5px 0; border-top: 1px solid var(--line); word-break: break-all; }
  td:first-child { color: var(--muted); width: 42%; }
  label { display:block; margin: 14px 0 6px; font-weight: 600; }
  input[type=text], input[type=password], input[type=number], textarea { width:100%; padding: 10px 12px; border-radius: 8px; border:1px solid var(--line); background:#0f1219; color: var(--fg); font: inherit; }
  .check { display:flex; gap:10px; align-items: flex-start; margin: 12px 0; font-weight: 400; }
  .check input { margin-top: 4px; }
  button { margin-top: 20px; background: var(--accent); color: white; border: 0; padding: 11px 18px; border-radius: 8px; font: inherit; font-weight: 600; cursor: pointer; }
  .error { border-color: var(--high); color: var(--high); }
  a { color: #8ea8ff; }
  code { font-size: 13px; }
`;

function page(title: string, body: string, logoUrl: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><main><header><img src="${escapeHtml(logoUrl)}" alt=""><div><h1>${escapeHtml(title)}</h1><div class="muted">StalkChain for Sentry</div></div></header>${body}</main></body></html>`;
}

function findingCard(f: Finding): string {
  const sigs = f.signals.map((s) => `<div class="sig"><span class="tag ${s.level}">${LABEL[s.level]}</span><span>${escapeHtml(s.text)}</span></div>`).join('');
  const facts = f.facts.length ? `<table>${f.facts.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`).join('')}</table>` : '';
  const errors = f.errors.map((e) => `<div class="sig"><span class="tag info">SKIP</span><span>${escapeHtml(e)}</span></div>`).join('');
  const notes = f.notes.length ? `<details><summary class="muted">StalkChain notes (${f.notes.length})</summary><ul>${f.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul></details>` : '';
  const link = `<a href="${solscan(f.address, f.kind === 'token' ? 'token' : 'account')}">Solscan</a>`;
  return `<section class="card"><h2>${escapeHtml(headline(f).replace(/`/g, ''))}</h2><div class="muted">Found in ${escapeHtml(f.source)} · ${link}</div>${sigs}${errors}${facts}${notes}</section>`;
}

export function renderReportPage(report: Report | null, issueUrl: string | null, logoUrl: string): string {
  if (!report) return page('StalkChain report', '<div class="card">Checking on-chain data… this page refreshes in a few seconds.</div><script>setTimeout(()=>location.reload(),4000)</script>', logoUrl);
  const top = report.blocking
    ? `<div class="card error">StalkChain refused the check: ${escapeHtml(report.blocking)}</div>`
    : report.findings.length
      ? report.findings.map(findingCard).join('')
      : '<div class="card">No Solana token mint or wallet address was found on this issue.</div>';
  const back = issueUrl ? `<p><a href="${escapeHtml(issueUrl)}">Back to the Sentry issue</a></p>` : '';
  return page(`StalkChain report: ${verdict(report)}`, `<p class="muted">Checked ${escapeHtml(report.createdAt)}. Read-only on-chain research, not financial advice.</p>${top}${back}`, logoUrl);
}

export interface SettingsForm {
  installationId: string;
  manageToken: string;
  orgSlug: string;
  hasKey: boolean;
  settings: Settings;
  error?: string;
}

export function renderSettingsPage(f: SettingsForm, logoUrl: string): string {
  const s = f.settings;
  const check = (name: keyof Settings, label: string, help: string) =>
    `<label class="check"><input type="checkbox" name="${name}" value="1" ${s[name] ? 'checked' : ''}><span>${label}<br><span class="muted">${help}</span></span></label>`;
  const body = `
  <p class="muted">Connected to the Sentry organization <b>${escapeHtml(f.orgSlug)}</b>. Every check runs on <b>your own</b> StalkChain API key and uses its credits.</p>
  ${f.error ? `<div class="card error">${escapeHtml(f.error)}</div>` : ''}
  <form method="post" action="/settings" class="card">
    <input type="hidden" name="installation" value="${escapeHtml(f.installationId)}">
    <input type="hidden" name="token" value="${escapeHtml(f.manageToken)}">
    <label for="apiKey">StalkChain API key</label>
    <input id="apiKey" name="apiKey" type="password" autocomplete="off" placeholder="${f.hasKey ? 'Saved. Leave blank to keep it.' : 'sc_...'}" ${f.hasKey ? '' : 'required'}>
    <div class="muted">Create one at <a href="https://data.stalkchain.com/dashboard" target="_blank" rel="noopener">data.stalkchain.com/dashboard</a>. It is stored encrypted and only used for this organization.</div>
    ${check('autoEnrich', 'Check every new issue', 'When an issue is created and its event carries a mint or wallet, add StalkChain context as a comment. Off: only alert rules and the Link Issue menu run checks.')}
    ${check('wallets', 'Check wallets (age and funding)', 'stalkchain_wallet_funding, one call for all wallets on the issue (up to 1,500 credits).')}
    ${check('deployer', "Add the deployer's launch history", 'stalkchain_token_deployer, 1,500 credits a token. Shows serial ruggers.')}
    ${check('scanMessages', 'Scan exception messages for bare addresses', 'Also picks up addresses that appear only in error text. An address the router does not know as a token is checked as a wallet.')}
    <label for="extraKeys">Extra tag or context keys</label>
    <input id="extraKeys" name="extraKeys" type="text" value="${escapeHtml(s.extraKeys)}" placeholder="order.mint=token, buyer=wallet">
    <div class="muted">Recognized automatically: tags and context keys ending in mint, token, token_address, wallet, owner, signer, payer, pubkey, and user.id.</div>
    <label for="maxAddresses">Most addresses checked per issue</label>
    <input id="maxAddresses" name="maxAddresses" type="number" min="1" max="10" value="${s.maxAddresses}">
    <div class="muted">A token check is stalkchain_token_onchain + stalkchain_token_quality + stalkchain_token_liquidity (1,250 credits). Repeats within 15 minutes are served from cache.</div>
    <button type="submit">Save</button>
  </form>`;
  return page(f.hasKey ? 'StalkChain settings' : 'Finish connecting StalkChain', body, logoUrl);
}

export function renderSavedPage(orgSlug: string, sentryUrl: string, manageUrl: string, balance: string | null, logoUrl: string): string {
  const back = `${sentryUrl}/settings/${encodeURIComponent(orgSlug)}/integrations/`;
  return page(
    'StalkChain is connected',
    `<div class="card"><p>New issues whose events carry a Solana mint or wallet now get a StalkChain comment.${balance ? ` Key balance: <b>${escapeHtml(balance)}</b>.` : ''}</p>
    <p>To enrich alerts, add the action <b>StalkChain: add on-chain context</b> to an alert rule. To check an address by hand, open an issue and use <b>Link Issue → StalkChain</b>.</p>
    <p><b>Bookmark your settings link</b> (it is the only way to change the key later, short of reinstalling):<br><code>${escapeHtml(manageUrl)}</code></p>
    <p><a href="${escapeHtml(back)}">Back to Sentry</a></p></div>`,
    logoUrl,
  );
}

export function renderLandingPage(installUrl: string, logoUrl: string): string {
  return page(
    'StalkChain for Sentry',
    `<div class="card"><p>Adds Solana on-chain context (token safety, liquidity, deployer history, wallet age and funding) to Sentry issues whose events carry a token mint or wallet address, using your own StalkChain API key.</p><p><a href="${escapeHtml(installUrl)}">Install in Sentry</a> · <a href="https://data.stalkchain.com/dashboard">Get a StalkChain API key</a></p></div>`,
    logoUrl,
  );
}

export function renderErrorPage(message: string, logoUrl: string): string {
  return page('Something went wrong', `<div class="card error">${escapeHtml(message)}</div>`, logoUrl);
}

export { short };
