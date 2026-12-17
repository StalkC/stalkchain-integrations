// Renders the Linear directory showcase images (1600x1000) from the app's real output:
// the issue text comes from src/alerts.ts, the comment from src/research.ts, the settings page from src/pages.ts.
// Run: npm run showcase  (bundles this file with esbuild, writes HTML, screenshots with headless Chromium)
import { mkdirSync, writeFileSync } from 'node:fs';
import { itemsFromAlertList } from '../src/alerts';
import { esc, settingsPage } from '../src/pages';
import { researchToken } from '../src/research';
import { StalkChain } from '../src/stalkchain';
import type { OrgRecord } from '../src/store';

const out = process.argv[2] ?? 'listing/showcase-html';
mkdirSync(out, { recursive: true });
const MINT = 'nxPqZ4F7ux8Vph5NFu25rEP6Kx9Gr1U6Fmj36Rjpump';

/** Tiny Markdown renderer for the subset the app writes. */
function md(src: string): string {
  const inline = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a>$1</a>');
  const html: string[] = [];
  let list = 0;
  const close = () => {
    while (list > 0) {
      html.push('</ul>');
      list--;
    }
  };
  for (const line of src.split('\n')) {
    const m = line.match(/^(\s*)- (.*)$/);
    if (m) {
      const depth = m[1]!.length >= 2 ? 2 : 1;
      while (list < depth) {
        html.push('<ul>');
        list++;
      }
      while (list > depth) {
        html.push('</ul>');
        list--;
      }
      html.push(`<li>${inline(m[2]!)}</li>`);
      continue;
    }
    close();
    if (line === '---') html.push('<hr>');
    else if (line.trim()) html.push(`<p>${inline(line)}</p>`);
  }
  close();
  return html.join('');
}

const CSS = `*{box-sizing:border-box}body{margin:0;width:1600px;height:1000px;font:15px/1.55 Inter,-apple-system,"Segoe UI",sans-serif;color:#e6e7eb;background:radial-gradient(1200px 700px at 85% -10%,#2b5ce6 0%,#141a3d 45%,#0a0c14 80%);overflow:hidden}
.wrap{position:absolute;inset:0;padding:64px 72px;display:flex;gap:56px}
.copy{width:430px;flex:none;padding-top:40px}.copy .logo{display:flex;gap:12px;align-items:center;font-weight:700;font-size:18px;margin-bottom:56px}.copy .logo img{width:44px;height:44px;border-radius:11px}
.copy h1{font-size:46px;line-height:1.08;letter-spacing:-.02em;margin:0 0 20px;font-weight:700}.copy p{font-size:19px;color:#aab1c4;margin:0}
.win{flex:1;background:#101218;border:1px solid #262a35;border-radius:14px;box-shadow:0 40px 120px rgba(0,0,0,.55);overflow:hidden;display:flex;flex-direction:column}
.bar{height:44px;border-bottom:1px solid #22252f;display:flex;align-items:center;padding:0 18px;gap:8px;color:#8a90a2;font-size:13px}.bar i{width:11px;height:11px;border-radius:50%;background:#2c303b;display:inline-block}
.body{display:flex;flex:1;min-height:0}.main{flex:1;padding:30px 40px;overflow:hidden}.side{width:250px;border-left:1px solid #22252f;padding:24px 20px;font-size:13px;color:#8a90a2}
.side div{margin-bottom:16px}.side b{display:block;color:#c9cdd8;font-weight:500;margin-top:4px}
.id{color:#8a90a2;font-size:13px;margin-bottom:8px}.title{font-size:24px;font-weight:600;margin:0 0 14px;color:#f2f3f6}
.chip{display:inline-flex;align-items:center;gap:6px;border:1px solid #2d3240;border-radius:999px;padding:2px 10px;font-size:12px;color:#c9cdd8}.chip:before{content:"";width:8px;height:8px;border-radius:50%;background:#2b5ce6}
.desc{color:#c9cdd8;font-size:14.5px}.desc p{margin:6px 0}.desc ul{margin:6px 0;padding-left:20px}.desc li{margin:2px 0}.desc code{background:#1b1e27;border:1px solid #2a2e3a;border-radius:5px;padding:1px 5px;font-size:12.5px}.desc a{color:#7aa2ff}.desc hr{border:0;border-top:1px solid #262a35;margin:12px 0}
.comment{margin-top:22px;border:1px solid #262a35;border-radius:10px;padding:16px 18px;background:#14161d}.who{display:flex;gap:10px;align-items:center;font-size:13px;color:#8a90a2;margin-bottom:6px}.who img{width:22px;height:22px;border-radius:6px}.who b{color:#e6e7eb}
.att{display:flex;gap:12px;align-items:center;border:1px solid #2a2e3a;border-radius:10px;padding:12px 14px;margin:14px 0 4px;background:#14161d}.att img{width:28px;height:28px;border-radius:7px}.att small{display:block;color:#8a90a2}
.frame{flex:1;border:0;background:#0b0d10}`;

function shell(headline: string, sub: string, inner: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body><div class="wrap">
<div class="copy"><div class="logo"><img src="../../public/icon.png">StalkChain for Linear</div><h1>${headline}</h1><p>${sub}</p></div>
<div class="win"><div class="bar"><i></i><i></i><i></i>&nbsp; Acme Research › Research</div>${inner}</div></div></body></html>`;
}

const side = (status: string, extra = '') => `<div class="side"><div>Status<b>${status}</b></div><div>Priority<b>High</b></div><div>Labels<b><span class="chip">StalkChain</span></b></div>${extra}</div>`;

async function main() {
  // 1. Alert -> issue
  const [alert] = itemsFromAlertList({
    data: {
      alerts: [
        {
          id: '6a440c61-0d19-45c7-92f3-52d51a5117b1',
          kind: 'smart_money_buy',
          token: MINT,
          chain: 'solana',
          symbol: 'DACITY',
          minTraders: 3,
          note: 'Ping when 3+ tracked traders buy Dacity',
          firedAt: '2026-12-17T14:05:08.052Z',
          firedDetail: '3 tracked traders bought $DACITY in the last 15 minutes: frankdegods, ansem, cupsey.',
        },
      ],
    },
  });
  writeFileSync(
    `${out}/1-alert-issue.html`,
    shell(
      'Your StalkChain alerts, filed as Linear issues',
      'Every alert you set in StalkChain that fires lands in the team you choose, labelled StalkChain, never duplicated.',
      `<div class="body"><div class="main"><div class="id">RES-214 · created by StalkChain</div><h2 class="title">${esc(alert!.title)}</h2><div class="desc">${md(alert!.description)}</div></div>${side('Triage', '<div>Created by<b>StalkChain (app)</b></div>')}</div>`,
    ),
  );

  // 2. Mention -> research comment + attachment
  const fakeFetch = async (url: string) =>
    Response.json(
      url.endsWith('stalkchain_token_quality')
        ? { data: { symbol: 'DACITY', organicScore: 71.2, organicScoreLabel: 'medium', isVerified: false, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 22.5, devBalancePercentage: 0.4 } } }
        : { data: { trackedHolderCount: 4, trackedValueUsd: 15320.4, trackedShareOfHoldersPct: 0.8, topHolders: [{ handle: 'frankdegods', valueUsd: 9000 }, { handle: 'ansem', valueUsd: 4100 }, { handle: 'cupsey', valueUsd: 2220 }] } },
    );
  const r = await researchToken(new StalkChain('sc_demo', fakeFetch), MINT);
  writeFileSync(
    `${out}/2-research-comment.html`,
    shell(
      'Research on any token or trader you mention',
      'Paste a Solana mint or trader:handle into an issue or comment. StalkChain replies with token quality and the tracked traders who hold it.',
      `<div class="body"><div class="main"><div class="id">RES-215</div><h2 class="title">Size a DACITY position?</h2><div class="desc"><p>Smart money alert fired on <code>${MINT}</code>. Check holder quality before we size.</p></div>
<div class="att"><img src="../../public/icon.png"><div><b>${esc(r.attachment!.title)}</b><small>${esc(r.attachment!.subtitle ?? '')}</small></div></div>
<div class="comment"><div class="who"><img src="../../public/icon.png"><b>StalkChain</b> just now</div><div class="desc">${md(r.comment)}</div></div></div>${side('In Progress', '<div>Assignee<b>Ana</b></div>')}</div>`,
    ),
  );

  // 3. Settings
  const org: OrgRecord = {
    orgId: 'org-1',
    orgName: 'Acme Research',
    accessToken: '',
    refreshToken: '',
    expiresAt: 0,
    appUserId: '',
    keyHint: 'x9Q2',
    stalkchainKeyEnc: 'x',
    teamId: 'team-1',
    enrich: true,
    feed: { enabled: true, type: 'buy', chain: 'solana', minUsd: 5000 },
    ingestToken: 'ingest_9f3kQ2vX0bL7pT4mN8sR1wY6',
    installedAt: '',
  };
  const settings = await settingsPage({
    org,
    teams: [
      { id: 'team-1', name: 'Research', key: 'RES' },
      { id: 'team-2', name: 'Trading', key: 'TRD' },
    ],
    csrf: 'x',
    ingestUrl: 'https://stalkchain-linear.workers.dev/alerts/org-1',
    notice: 'Saved. New alerts will appear as issues within 5 minutes.',
  }).text();
  writeFileSync(`${out}/settings-page.html`, settings.replace('src="/icon.png"', 'src="../../public/icon.png"'));
  writeFileSync(
    `${out}/3-settings.html`,
    shell(
      'Your key, your team, your rules',
      'Each workspace connects its own StalkChain API key, stored encrypted. Pick the team, the feed filters and whether to add research.',
      `<iframe class="frame" src="settings-page.html"></iframe>`,
    ),
  );
}

main();
