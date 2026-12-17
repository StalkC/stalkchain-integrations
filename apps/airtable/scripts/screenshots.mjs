// Renders listing/screenshots/*.png from preview/preview.tsx with headless Chrome (off-screen,
// never takes focus). Requires Google Chrome; set CHROME=/path/to/chrome to override.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const out = resolve('preview/dist');
mkdirSync(out, { recursive: true });
await build({
  entryPoints: ['preview/preview.tsx'],
  bundle: true,
  outfile: `${out}/preview.js`,
  format: 'iife',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
});
writeFileSync(`${out}/index.html`, '<!doctype html><meta charset="utf-8"><div id="root"></div><script src="preview.js"></script>');

for (const shot of ['setup', 'estimate', 'running', 'settings']) {
  const file = resolve(`listing/screenshots/${shot}.png`);
  execFileSync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--window-size=1600,1000',
    '--virtual-time-budget=2000',
    `--screenshot=${file}`,
    `file://${out}/index.html?shot=${shot}`,
  ], { stdio: 'ignore' });
  console.log(`wrote ${file}`);
}
