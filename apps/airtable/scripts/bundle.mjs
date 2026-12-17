// Build check: bundle the extension the way `block release` does (esbuild, browser target) so a
// broken import or a Node-only dependency fails CI. The real release bundle is built by the
// Airtable CLI (`block release` / `block submit`); this output is not uploaded anywhere.
import { build } from 'esbuild';
import { statSync } from 'node:fs';

const outfile = 'dist/bundle.js';
await build({
  entryPoints: ['frontend/index.tsx'],
  bundle: true,
  outfile,
  format: 'iife',
  platform: 'browser',
  // Same targets as @airtable/blocks-esbuild-bundler, which `block release` uses.
  target: ['chrome91', 'firefox94', 'safari14.1', 'edge107'],
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
});
console.log(`bundled ${outfile} (${Math.round(statSync(outfile).size / 1024)} KB)`);
