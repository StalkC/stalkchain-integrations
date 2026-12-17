// Renders the app's real Block Kit output (src/blocks.ts) into Slack-like HTML pages for the
// Marketplace screenshots. Run with `npm run screenshots` (esbuild + headless Chrome, off-screen).
// The data below is example data for illustration.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evmTokenBlocks, firedAlertBlocks, homeView, settingsModal, solanaTokenBlocks, traderBlocks, walletBlocks } from '../src/blocks';

const out = process.argv[2] ?? 'listing/screenshots/html';
mkdirSync(out, { recursive: true });

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const WALLET = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';

function mrkdwn(t: string): string {
  return t
    .replace(/<#(C[A-Z0-9]+)>/g, '<span class="mention">#stalkchain-alerts</span>')
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, '<a>$2</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
    .replace(/\n/g, '<br>');
}

function renderBlocks(blocks: any[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'header':
          return `<div class="hdr">${b.text.text}</div>`;
        case 'section':
          return b.fields
            ? `<div class="fields">${b.fields.map((f: any) => `<div>${mrkdwn(f.text)}</div>`).join('')}</div>`
            : `<div class="sec">${mrkdwn(b.text.text)}</div>`;
        case 'context':
          return `<div class="ctx">${b.elements.map((e: any) => mrkdwn(e.text)).join(' ')}</div>`;
        case 'actions':
          return `<div class="acts">${b.elements.map((e: any) => `<span class="btn ${e.style ?? ''}">${e.text.text}</span>`).join('')}</div>`;
        case 'divider':
          return '<hr>';
        case 'input': {
          const el = b.element;
          let control = '<div class="inp">sc_••••••••••••••••</div>';
          if (el.type === 'conversations_select') control = '<div class="inp"># stalkchain-alerts ▾</div>';
          if (el.type === 'checkboxes')
            control = el.options.map((o: any) => `<div class="chk">${(el.initial_options ?? []).some((i: any) => i.value === o.value) ? '☑' : '☐'} ${o.text.text}</div>`).join('');
          if (el.type === 'number_input') control = `<div class="inp">${el.initial_value ?? ''}</div>`;
          return `<div class="field"><div class="lbl">${b.label.text}${b.optional ? ' <i>(optional)</i>' : ''}</div>${control}${b.hint ? `<div class="hint">${b.hint.text}</div>` : ''}</div>`;
        }
        default:
          return '';
      }
    })
    .join('');
}

const css = `*{box-sizing:border-box}body{margin:0;width:1600px;height:1000px;font:15px/1.46 -apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1d1c1d;display:flex;background:#fff}
.side{width:260px;background:#3f0e40;color:#cfc3cf;padding:18px 0}.ws{color:#fff;font-weight:800;font-size:18px;padding:0 18px 14px;border-bottom:1px solid #5c2c5d}
.side div.it{padding:4px 18px}.side .on{background:#1164a3;color:#fff}.side .sec2{margin-top:14px;padding:4px 18px;font-weight:600}
.main{flex:1;display:flex;flex-direction:column}.top{height:58px;border-bottom:1px solid #ddd;padding:16px 22px;font-weight:800;font-size:18px}
.feed{flex:1;padding:18px 22px;overflow:hidden}.msg{display:flex;gap:10px;margin-bottom:18px}.av{width:38px;height:38px;border-radius:6px;flex:none}
.av.u{background:#e8912d}.av.b{background:url(../../icon-512.png) center/cover}.who{font-weight:800}.who small{font-weight:400;color:#616061;margin-left:6px}.app{background:#ddd;color:#555;font-size:11px;padding:0 4px;border-radius:3px;margin-left:4px;font-weight:600}
.body{max-width:900px}.hdr{font-weight:800;font-size:18px;margin:4px 0}.sec{margin:4px 0}.fields{display:grid;grid-template-columns:1fr 1fr;gap:6px 30px;margin:8px 0;max-width:640px}
.ctx{color:#616061;font-size:13px;margin:6px 0}.acts{margin:8px 0;display:flex;gap:8px}.btn{border:1px solid #bbb;border-radius:4px;padding:4px 12px;font-weight:700;font-size:14px}
.btn.primary{background:#007a5a;color:#fff;border-color:#007a5a}.btn.danger{color:#e01e5a}code{background:#f6f6f6;border:1px solid #e3e3e3;border-radius:3px;padding:0 3px;color:#e01e5a;font-size:13px}
a{color:#1264a3}.unf{border-left:4px solid #ddd;padding-left:12px;margin-top:6px}.mention{background:#e8f5fa;color:#1264a3;padding:0 2px}
hr{border:0;border-top:1px solid #e3e3e3;margin:12px 0}.cmp{margin:0 22px 18px;border:1px solid #bbb;border-radius:8px;padding:12px;color:#1d1c1d}
.home{padding:24px 40px;max-width:980px}.overlay{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center}
.modal{width:620px;background:#fff;border-radius:8px;box-shadow:0 10px 40px rgba(0,0,0,.4)}.mt{font-weight:800;font-size:22px;padding:20px 28px;border-bottom:1px solid #ddd}
.mb{padding:18px 28px}.mf{padding:14px 28px;border-top:1px solid #ddd;display:flex;justify-content:flex-end;gap:10px}.field{margin-bottom:16px}.lbl{font-weight:700;margin-bottom:6px}.lbl i{font-weight:400;color:#616061}
.inp{border:1px solid #868686;border-radius:4px;padding:8px 10px;min-height:38px}.hint{color:#616061;font-size:13px;margin-top:4px}.chk{margin:4px 0}`;

function page(channel: string, feed: string, opts: { composer?: string; mainHtml?: string; active?: string } = {}): string {
  const items = ['research', 'stalkchain-alerts', 'general', 'trading-desk'];
  const side = `<div class="side"><div class="ws">Acme Research</div><div class="sec2">Channels</div>${items
    .map((c) => `<div class="it ${opts.active === c ? 'on' : ''}"># ${c}</div>`)
    .join('')}<div class="sec2">Apps</div><div class="it ${opts.active === 'app' ? 'on' : ''}">StalkChain</div></div>`;
  const main =
    opts.mainHtml ??
    `<div class="top">${channel}</div><div class="feed">${feed}</div><div class="cmp">${opts.composer ?? 'Message ' + channel}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${side}<div class="main">${main}</div></body></html>`;
}

const user = (name: string, time: string, text: string) =>
  `<div class="msg"><div class="av u"></div><div class="body"><div class="who">${name}<small>${time}</small></div>${mrkdwn(text)}</div></div>`;
const bot = (time: string, inner: string) =>
  `<div class="msg"><div class="av b"></div><div class="body"><div class="who">StalkChain<span class="app">APP</span><small>${time}</small></div>${inner}</div></div>`;

const quality = {
  token: MINT, symbol: 'Bonk', verified: true, organicScore: 91, organicScoreLabel: 'high', tags: ['verified', 'strict', 'community'],
  holders: 982114, marketCapUsd: 1.62e9, liquidityUsd: 2.41e7,
  audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercent: 21.4, devBalancePercent: 0, tokensMintedByDev: 1 },
  organicVolumeShare: { '24h': 72.5 },
};

const scenes: Record<string, string> = {
  '1-token-command': page(
    '# research',
    user('Maya', '10:41 AM', 'Is BONK’s volume real? Checking before the call.') +
      user('Maya', '10:42 AM', `<code>/stalkchain token ${MINT}</code>`) +
      bot('10:42 AM', renderBlocks(solanaTokenBlocks(quality, { charged: 250 }))),
    { active: 'research' },
  ),
  '2-trader-command': page(
    '# trading-desk',
    user('Leo', '2:14 PM', '<code>/stalkchain trader unipcs</code>') +
      bot(
        '2:14 PM',
        renderBlocks(
          traderBlocks(
            'unipcs',
            {
              identity: { handle: 'unipcs', displayName: 'Unipcs', pnlUsd: 1843200, volumeUsd: 2.21e7, trades: 4120, followers: 18200, wallets: { solana: [WALLET] } },
              portfolio: { totalValueUsd: 642000, topHoldings: [{ symbol: 'WIF', valueUsd: 180000, portfolioPct: 28 }, { symbol: 'POPCAT', valueUsd: 121000, portfolioPct: 19 }, { symbol: 'BONK', valueUsd: 64000, portfolioPct: 10 }] },
              closedPositions: { closedSampled: 100, wins: 58, losses: 42, winRatePct: 58, best: { token: 'WIF', realizedPnlUsd: 412000 }, worst: { token: 'MEW', realizedPnlUsd: -38000 } },
            },
            { charged: 1000 },
          ),
        ),
      ),
    { active: 'trading-desk' },
  ),
  '3-wallet-command': page(
    '# research',
    user('Sam', '4:02 PM', `<code>/stalkchain wallet ${WALLET}</code>`) +
      bot(
        '4:02 PM',
        renderBlocks(
          walletBlocks(
            {
              wallet: WALLET, totalValueUsd: 3.82e6, holdingCount: 27,
              byChain: [{ chain: 'solana', chainLabel: 'Solana', valueUsd: 3.1e6 }, { chain: 'base', chainLabel: 'Base', valueUsd: 7.2e5 }],
              holdings: [
                { symbol: 'SOL', valueUsd: 1.9e6, portfolioPct: 49.7, chainLabel: 'Solana' },
                { symbol: 'JUP', valueUsd: 6.1e5, portfolioPct: 16, chainLabel: 'Solana' },
                { symbol: 'USDC', valueUsd: 5.2e5, portfolioPct: 13.6, chainLabel: 'Base' },
                { symbol: 'WIF', valueUsd: 3.3e5, portfolioPct: 8.6, chainLabel: 'Solana' },
                { symbol: 'AERO', valueUsd: 2.0e5, portfolioPct: 5.2, chainLabel: 'Base' },
              ],
            },
            { charged: 250 },
          ),
        ),
      ),
    { active: 'research' },
  ),
  '4-link-unfurl': page(
    '# general',
    user('Priya', '11:20 AM', `anyone looked at this one? <a>https://solscan.io/token/${MINT}</a>`) +
      `<div class="unf" style="margin-left:48px;max-width:900px">${renderBlocks(solanaTokenBlocks(quality, { charged: 250 }))}</div>`,
    { active: 'general' },
  ),
  '5-alerts-channel': page(
    '# stalkchain-alerts',
    bot('9:03 AM', renderBlocks(firedAlertBlocks({ id: '1', kind: 'smart_money_buy', token: MINT, symbol: 'BONK', status: 'fired', firedAt: '2026-12-17T09:03:00Z', firedDetail: '$BONK: 4 tracked traders bought within 3 minutes' }).blocks)) +
      bot('9:41 AM', renderBlocks(firedAlertBlocks({ id: '2', kind: 'price_above', token: MINT, symbol: 'BONK', priceUsd: 0.000031, status: 'fired', firedAt: '2026-12-17T09:41:00Z', firedDetail: '$BONK: price crossed $0.000031' }).blocks)) +
      bot('10:15 AM', renderBlocks(firedAlertBlocks({ id: '3', kind: 'liquidity_drop', token: WALLET, symbol: 'NEWCOIN', status: 'fired', firedAt: '2026-12-17T10:15:00Z', firedDetail: '$NEWCOIN: sell depth within 2% fell 63% since the alert was made' }).blocks)),
    { active: 'stalkchain-alerts' },
  ),
  '6-app-home': page('', '', {
    active: 'app',
    mainHtml: `<div class="top">StalkChain · Home</div><div class="home">${renderBlocks(
      homeView({ connected: true, keyHint: 'sc_…7f3a', credits: 1250000, alertsChannel: 'C0ALERTS', unfurls: true, feedEnabled: false, canEdit: true }).blocks,
    )}</div><div class="overlay"><div class="modal"><div class="mt">StalkChain settings</div><div class="mb">${renderBlocks(
      settingsModal({ connected: true, alertsChannel: 'C0ALERTS', unfurls: true, feedEnabled: false }).blocks,
    )}</div><div class="mf"><span class="btn">Cancel</span><span class="btn primary">Save</span></div></div></div>`,
  }),
};

for (const [name, html] of Object.entries(scenes)) writeFileSync(join(out, `${name}.html`), html);
console.log(`wrote ${Object.keys(scenes).length} pages to ${out}`);
