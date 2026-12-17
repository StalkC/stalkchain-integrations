/**
 * Renders the listing screenshots from the plugin's real card renderer (src/render.ts) with
 * fixture data, using headless Chrome (no window, never takes focus). Output: listing/screenshots/.
 *
 *   npm run screenshots            # CHROME=/path/to/chrome to override the browser
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "sc-shots-"));
const entry = join(work, "entry.mjs");
await build({
	stdin: {
		contents: `export * from "./src/render.ts"; export * from "./src/cards.ts"; export * from "./tests/fixtures.ts";`,
		resolveDir: root,
		loader: "ts",
	},
	bundle: true,
	format: "esm",
	platform: "node",
	outfile: entry,
	logLevel: "error",
});
const m = await import(pathToFileURL(entry).href);

const at = Date.UTC(2026, 11, 17, 12, 0);
const token = m.renderCard(m.normalizeToken(m.MINT, { ...m.ONCHAIN, imageUrl: null }, m.KOL), at, false);
const trader = m.renderCard(m.normalizeTrader("sample_trader", m.TRADER_REPORT), at, false);

const page = (title, lead, card, after) => `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#f6f6f8;font:17px/1.6 Georgia,serif;color:#1b1b1f}
header{background:#fff;border-bottom:1px solid #e5e5ea;padding:18px 64px;font:600 16px system-ui,sans-serif}
main{max-width:720px;margin:40px auto;background:#fff;padding:40px 56px;border-radius:14px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
h1{font:700 34px/1.2 system-ui,sans-serif;margin:0 0 8px}.meta{font:13px system-ui,sans-serif;color:#888;margin-bottom:24px}
.slot{margin:24px 0}</style></head><body><header>My crypto blog · built with EmDash</header><main>
<h1>${title}</h1><div class="meta">December 17, 2026 · 4 min read</div><p>${lead}</p><div class="slot">${card}</div><p>${after}</p></main></body></html>`;

const shots = [
	["token-card.png", page("Is BONK still safe to hold?", "Before writing about any memecoin I check the live numbers. Here is the card for the token, straight from StalkChain:", token, "The card updates on its own, so readers always see the current price, holders and safety read rather than the numbers from the day I wrote this.")],
	["trader-card.png", page("The trader everyone is copying this week", "We profile one tracked trader every Friday. This is their live record:", trader, "Win rate and PnL come from their closed positions on chain, not from screenshots.")],
];

const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
for (const [file, html] of shots) {
	const src = join(work, file.replace(".png", ".html"));
	writeFileSync(src, html);
	execFileSync(chrome, [
		"--headless=new",
		"--disable-gpu",
		"--hide-scrollbars",
		"--force-device-scale-factor=1",
		"--window-size=1280,800",
		`--user-data-dir=${join(work, "profile")}`,
		`--screenshot=${join(root, "listing", "screenshots", file)}`,
		pathToFileURL(src).href,
	], { stdio: "ignore" });
	console.log(`listing/screenshots/${file}`);
}
