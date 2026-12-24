// Renders the app's real messages (src/messages.ts) into chat-style HTML pages for the App
// Directory carousel. Run with `npm run screenshots`. All numbers below are example data.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { html } from '../src/format';
import { helpMessage, leaderboardMessage, smartMoneyMessage, solanaTokenMessage, walletMessage, type Message } from '../src/messages';

const [out, iconPath] = process.argv.slice(2);
const icon = `data:image/png;base64,${readFileSync(iconPath).toString('base64')}`;
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const WALLET = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';

/** The markdown the app uses: bold, code, timestamps and backslash escapes. */
function markdown(text: string): string {
  const literal: string[] = [];
  const keep = (s: string) => `\u0000${literal.push(s) - 1}\u0000`;
  return html(text.replace(/\\([^A-Za-z0-9\s])/g, (_, c) => keep(html(c))))
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/&lt;t:\d+:R&gt;/g, '<span class="time">12 minutes ago</span>')
    .replace(/\n/g, '<br>')
    .replace(/\u0000(\d+)\u0000/g, (_, n) => literal[Number(n)]);
}

function render(m: Message): string {
  const embeds = m.embeds.map((e) => {
    const fields = (e.fields ?? []).map((f) => `<div class="${f.inline ? 'field' : 'field wide'}"><b>${markdown(f.name)}</b><div>${markdown(f.value)}</div></div>`).join('');
    return `<div class="embed" style="border-color:#${e.color.toString(16).padStart(6, '0')}">
      ${e.title ? `<div class="title">${markdown(e.title)}</div>` : ''}${e.description ? `<div class="desc">${markdown(e.description)}</div>` : ''}
      ${fields ? `<div class="fields">${fields}</div>` : ''}${e.footer ? `<div class="foot">${html(e.footer.text)}</div>` : ''}</div>`;
  });
  const rows = (m.components ?? []).map((r) => `<div class="row">${r.components.map((b) => `<span class="btn">${html(b.label)} ↗</span>`).join('')}</div>`);
  return embeds.join('') + rows.join('');
}

const css = `*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;background:#1e2027;color:#dbdee1;font:15px/1.4 'Helvetica Neue',Arial,sans-serif;display:flex;overflow:hidden}
.pitch{width:400px;padding:64px 40px;background:#2d5be3;color:#fff;display:flex;flex-direction:column}.pitch img{width:64px;border-radius:14px}.pitch h1{font-size:40px;line-height:1.12;margin:auto 0 16px;letter-spacing:-.02em}.pitch p{font-size:19px;margin:0 0 auto;opacity:.92}.pitch small{opacity:.8}
.chat{flex:1;display:flex;flex-direction:column;justify-content:center;padding:28px 40px}.used{color:#a5a9b1;font-size:14px;margin:0 0 8px 54px}.used b{color:#c9cdfb;font-weight:500}
.msg{display:flex;gap:14px}.msg>img{width:40px;height:40px;border-radius:50%}.who{font-weight:600;color:#fff;margin-bottom:6px}.app{background:#5865f2;border-radius:4px;font-size:11px;padding:1px 5px;margin-left:6px;vertical-align:1px}
.embed{background:#292b33;border-left:4px solid;border-radius:4px;padding:14px 16px;width:640px}.title{font-weight:700;font-size:17px;color:#fff;margin-bottom:6px}.desc{font-size:14.5px;line-height:1.45}
.fields{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;margin-top:10px;font-size:14px}.wide{grid-column:1/-1}.foot{color:#a5a9b1;font-size:12px;margin-top:12px}
code{background:#1a1b21;border-radius:3px;padding:1px 4px;font:12.5px ui-monospace,Menlo,monospace}.time{background:#383a43;border-radius:3px;padding:0 3px}.row{display:flex;gap:8px;margin-top:8px}.btn{background:#3f424c;color:#fff;border-radius:8px;padding:7px 14px;font-size:14px}`;

function scene(name: string, title: string, text: string, command: string, m: Message) {
  writeFileSync(
    join(out, `${name}.html`),
    `<!doctype html><meta charset="utf-8"><style>${css}</style><div class="pitch"><img src="${icon}"><h1>${title}</h1><p>${text}</p><small>Example data</small></div>
<div class="chat"><div class="used"><b>maya</b> used <b>/stalkchain ${command}</b></div><div class="msg"><img src="${icon}"><div><div class="who">StalkChain<span class="app">APP</span></div>${render(m)}</div></div></div>`,
  );
}

scene('1-token', 'Check a token before you talk about it', 'Real or wash-traded volume, live mint authority and who holds the supply.', 'token',
  solanaTokenMessage(MINT, {
    symbol: 'Bonk', verified: true, organicScore: 91, organicScoreLabel: 'high', holders: 982114, marketCapUsd: 1.62e9, liquidityUsd: 2.41e7,
    audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercent: 21.4, devBalancePercent: 0 }, organicVolumeShare: { '24h': 72.5 },
  }, { charged: 250 }));
scene('2-smart-money', 'See what several traders just bought', 'Tokens that three or more tracked traders entered in the same window.', 'smart-money',
  smartMoneyMessage(60, {
    alertsScanned: 80,
    matches: [
      { token: 'WIF', tokenAddress: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', chain: 'solana', distinctTraders: 5, lastEntryAt: '2026-12-24T06:20:00Z', traders: [{ handle: 'trader_one' }, { handle: 'trader_two' }, { handle: 'trader_three' }] },
      { token: 'BONK', tokenAddress: MINT, chain: 'solana', distinctTraders: 3, lastEntryAt: '2026-12-24T06:20:00Z', traders: [{ handle: 'trader_four' }, { handle: 'trader_one' }, { handle: 'trader_five' }] },
    ],
  }, { charged: 125 }));
scene('3-wallet', 'Open any wallet', 'What it holds and what it is worth, on Solana and six EVM chains.', 'wallet',
  walletMessage(WALLET, {
    totalValueUsd: 3.82e6, holdingCount: 27, byChain: [{ chain: 'solana', chainLabel: 'Solana', valueUsd: 3.1e6 }, { chain: 'base', chainLabel: 'Base', valueUsd: 7.2e5 }],
    holdings: [['SOL', 1.9e6, 49.7, 'Solana'], ['JUP', 6.1e5, 16, 'Solana'], ['USDC', 5.2e5, 13.6, 'Base'], ['WIF', 3.3e5, 8.6, 'Solana'], ['AERO', 2e5, 5.2, 'Base']].map(
      ([symbol, valueUsd, portfolioPct, chainLabel]) => ({ symbol, valueUsd, portfolioPct, chainLabel }) as { symbol: string; valueUsd: number; portfolioPct: number; chainLabel: string },
    ),
  }, { charged: 250 }));
scene('4-traders', 'Find traders worth watching', 'Ranked by profit over 24 hours, 7 days, 30 days or all time.', 'traders',
  leaderboardMessage('7d', {
    traders: [976696, 801441, 612300, 540120, 498700, 377410, 301990, 254600, 221080, 190440].map((pnlUsd, i) => ({ rank: i + 1, handle: `trader_${i + 1}`, pnlUsd, trades: 1200 - i * 90, followers: 48000 - i * 3900 })),
  }, { charged: 250 }));
scene('5-help', 'Set up in two minutes', 'Connect one key for the whole server, or your own. It never trades and cannot read your messages.', 'help', helpMessage('https://discord.stalkchain.com/setup'));
