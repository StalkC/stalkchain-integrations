// Validates manifest.yaml against Slack's published app manifest JSON schema
// (vendored from https://github.com/slackapi/manifest-schema, v0.9.0, MIT) and checks that
// the manifest and wrangler.toml agree on scopes and that every URL points at one host.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = parse(readFileSync(join(root, 'manifest.yaml'), 'utf8'));
const schema = JSON.parse(readFileSync(join(root, 'scripts/slack-manifest.schema.1.0.0.json'), 'utf8'));

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(schema);
const errors = [];
if (!validate(manifest)) {
  for (const e of validate.errors ?? []) errors.push(`schema: ${e.instancePath || '/'} ${e.message}`);
}

// Slack Marketplace: the short description must be 10 words or fewer.
const shortWords = (manifest.display_information?.description ?? '').trim().split(/\s+/).length;
if (shortWords > 10) errors.push(`display_information.description has ${shortWords} words; Slack Marketplace allows 10`);

const wrangler = readFileSync(join(root, 'wrangler.toml'), 'utf8');
const scopesVar = /SLACK_BOT_SCOPES\s*=\s*"([^"]+)"/.exec(wrangler)?.[1] ?? '';
const workerScopes = scopesVar.split(',').map((s) => s.trim()).sort();
const manifestScopes = [...(manifest.oauth_config?.scopes?.bot ?? [])].sort();
if (workerScopes.join(',') !== manifestScopes.join(',')) {
  errors.push(`scopes differ: wrangler.toml [${workerScopes}] vs manifest.yaml [${manifestScopes}]`);
}

const urls = [
  ...(manifest.oauth_config?.redirect_urls ?? []),
  ...(manifest.features?.slash_commands ?? []).map((c) => c.url),
  manifest.settings?.event_subscriptions?.request_url,
  manifest.settings?.interactivity?.request_url,
  manifest.app_directory?.direct_install_url,
  manifest.app_directory?.installation_landing_page,
].filter(Boolean);
const hosts = new Set(urls.map((u) => new URL(u).host));
if (hosts.size !== 1) errors.push(`app URLs use more than one host: ${[...hosts].join(', ')}`);
const expectPath = (u, p) => new URL(u).pathname === p || errors.push(`${u} should end in ${p}`);
expectPath(manifest.settings.event_subscriptions.request_url, '/slack/events');
expectPath(manifest.settings.interactivity.request_url, '/slack/events');
for (const c of manifest.features.slash_commands) expectPath(c.url, '/slack/events');
for (const u of manifest.oauth_config.redirect_urls) expectPath(u, '/slack/oauth_redirect');

if (errors.length) {
  console.error(`manifest.yaml is invalid:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`manifest.yaml valid (Slack manifest schema v1, ${manifestScopes.length} bot scopes, host ${[...hosts][0]})`);
