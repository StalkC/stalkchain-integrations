// Checks manifest.json and the listing copy against Discord's published limits, offline.
// https://docs.discord.com/developers/interactions/application-commands
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { host, application, commands } = JSON.parse(read('manifest.json'));
const listing = read('listing/listing.md');
const errors = [];
const check = (ok, message) => ok || errors.push(message);
const length = (value, min, max, what) => check(value?.length >= min && value.length <= max, `${what}: ${value?.length} characters, allowed ${min}-${max}`);

let size = 0;
function checkOption(o, path) {
  const where = `${path} ${o.name}`;
  check(/^[-_\p{Ll}\p{N}]{1,32}$/u.test(o.name), `${where}: invalid name`);
  length(o.description, 1, 100, `${where} description`);
  size += o.name.length + o.description.length;
  check((o.choices?.length ?? 0) <= 25, `${where}: more than 25 choices`);
  for (const c of o.choices ?? []) {
    length(c.name, 1, 100, `${where} choice`);
    size += c.name.length + String(c.value).length;
  }
  const options = o.options ?? [];
  check(options.length <= 25, `${where}: more than 25 options`);
  check(!options.some((x, i) => x.required && options.slice(0, i).some((y) => !y.required)), `${where}: required options must come first`);
  for (const child of options) checkOption(child, where);
}
for (const c of commands) checkOption(c, '/');
check(size <= 8000, `commands use ${size} characters, allowed 8000`);

length(application.description, 1, 400, 'description');
check(application.tags.length >= 1 && application.tags.length <= 5, 'tags: 1 to 5');
for (const t of application.tags) length(t, 1, 20, `tag "${t}"`);
for (const [context, { oauth2_install_params: p }] of Object.entries(application.integration_types_config)) {
  check(p.scopes.join() === 'applications.commands' && p.permissions === '0', `install context ${context}: the app needs no bot user and no permissions`);
}
for (const url of [application.interactions_endpoint_url, application.event_webhooks_url]) check(url.startsWith(`${host}/`), `${url} is not on ${host}`);

// Listing copy that is pasted into the portal sits in fenced blocks under these headings.
const block = (heading) => listing.split(`## ${heading}\n`)[1]?.match(/```(?:text|markdown)\n([\s\S]*?)\n```/)?.[1];
length(block('Summary'), 1, 200, 'listing Summary');
check(block('Expanded description'), 'listing Expanded description is missing');
check(block('Description') === application.description, 'listing Description differs from manifest.json');
check(block('Tags') === application.tags.join('\n'), 'listing Tags differ from manifest.json');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`manifest.json and listing copy are within Discord's limits (${size}/8000 command characters)`);
