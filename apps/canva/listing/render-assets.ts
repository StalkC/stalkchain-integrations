/**
 * Writes the HTML pages behind the listing images (cards drawn by the app's real renderer,
 * src/card/render.ts). listing/render-assets.sh screenshots them with headless Chrome.
 *
 *   npx tsx listing/render-assets.ts <outDir>
 *
 * The numbers are sample values for the listing, not live data.
 */
/* eslint-disable no-console */
import fs from "node:fs";
import path from "node:path";
import { cardToSvg, layoutCard, type CardLabels } from "../src/card/render";
import type { TokenCard, TraderCard } from "../src/card/types";

const out = process.argv[2];
if (!out) throw new Error("usage: tsx listing/render-assets.ts <outDir>");
fs.mkdirSync(out, { recursive: true });

const labels: CardLabels = {
  solana: "Solana",
  price: "Price",
  change24h: "24h",
  holders: "Holders",
  trackedHolders: "Tracked traders holding",
  trackedValue: "Tracked traders' value",
  pnlAllTime: "Profit, all time",
  winRate: "Win rate",
  closedSample: (n) => `${n} closed trades`,
  trades: "Trades",
  followers: "Followers",
  portfolio: "Portfolio",
  verified: "Verified",
  source: "Live data from StalkChain",
};

const token: TokenCard = {
  kind: "token",
  mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  name: "Bonk",
  symbol: "BONK",
  priceUsd: 0.00002417,
  change24hPct: 8.62,
  holders: 948_310,
  trackedHolders: 37,
  trackedValueUsd: 412_800,
  generatedAt: "2026-12-17T14:05:00.000Z",
  notes: [],
};

const trader: TraderCard = {
  kind: "trader",
  handle: "solwhale",
  displayName: "Sol Whale",
  verified: true,
  pnlUsd: 284_350,
  winRatePct: 58,
  closedSampled: 100,
  trades: 1_204,
  followers: 12_870,
  portfolioValueUsd: 96_400,
  generatedAt: "2026-12-17T14:05:00.000Z",
  notes: [],
};

const tokenSvg = cardToSvg(layoutCard(token, labels));
const traderSvg = cardToSvg(layoutCard(trader, labels));
const img = (svg: string, style = "") =>
  `<img style="display:block;${style}" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}">`;
const page = (body: string, css = "") =>
  `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}html,body{margin:0}body{font-family:-apple-system,"Helvetica Neue",Arial,sans-serif}${css}</style></head><body>${body}</body></html>`;

const write = (name: string, html: string) => {
  fs.writeFileSync(path.join(out, name), html);
  console.log(path.join(out, name));
};

// Cards at their real size.
write("card-token.html", page(img(tokenSvg)));
write("card-trader.html", page(img(traderSvg)));

// App panel, as the side panel draws it (App UI Kit look, light theme).
const panel = (scale = 1) => `
<div class="panel" style="zoom:${scale}">
  <div class="seg"><span class="on">Token</span><span>Trader</span></div>
  <label>Solana token mint</label>
  <div class="input">${token.mint}</div>
  <div class="btn primary">Get live stats</div>
  ${img(tokenSvg, "width:100%;border-radius:8px;margin-top:16px")}
  <div class="btn primary">Add as image</div>
  <div class="btn secondary">Add as editable text</div>
  <div class="btn tertiary">Disconnect StalkChain</div>
</div>`;
const panelCss = `.panel{width:360px;padding:16px;background:#fff;color:#0e1318;font-size:14px}
.seg{display:flex;background:#eef0f3;border-radius:8px;padding:2px;margin-bottom:16px}.seg span{flex:1;text-align:center;padding:7px;border-radius:6px;font-weight:600;color:#55606b}.seg .on{background:#fff;color:#0e1318;box-shadow:0 1px 2px rgba(0,0,0,.15)}
label{display:block;font-weight:600;margin-bottom:6px}.input{border:1px solid #c5ccd3;border-radius:8px;padding:9px 10px;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.btn{margin-top:10px;border-radius:8px;padding:10px;text-align:center;font-weight:600}.primary{background:#8b3dff;color:#fff}.secondary{background:#eef0f3;color:#0e1318}.tertiary{color:#55606b}`;
write("panel.html", page(panel(), `body{background:#fff}${panelCss}`));

// Featured image (2400x1800, editorial + contextual): light brand tint, the panel and the card in a design.
write(
  "featured.html",
  page(
    `<div class="stage">
      <div class="side">${panel(1.9)}</div>
      <div class="design">
        <div class="post">${img(tokenSvg, "width:100%")}${img(traderSvg, "width:100%;margin-top:40px")}</div>
      </div>
    </div>`,
    `body{width:2400px;height:1800px;background:#e7ecff;overflow:hidden}${panelCss}
     .stage{position:absolute;inset:0;display:flex;align-items:center;gap:90px;padding:0 120px}
     .side{background:#252627;padding:36px;border-radius:36px;box-shadow:0 30px 80px rgba(26,21,96,.25)}
     .side .panel{border-radius:16px}
     .design{flex:1;display:flex;justify-content:center}
     .post{width:1180px;background:#fff;padding:60px;border-radius:28px;box-shadow:0 30px 80px rgba(26,21,96,.2)}`,
  ),
);

// App icon (512x512, full bleed, no transparency): the StalkChain mark, scaled so its
// rounded corners fall outside the square, on the same gradient.
const logo = fs.readFileSync(
  path.join(__dirname, "..", "..", "..", "make", "logo.png"),
);
write(
  "icon.html",
  page(
    `<img src="data:image/png;base64,${logo.toString("base64")}" style="position:absolute;width:600px;height:600px;left:-44px;top:-44px">`,
    `body{width:512px;height:512px;overflow:hidden;position:relative;background:linear-gradient(135deg,#17135c,#2d5ce8)}`,
  ),
);
