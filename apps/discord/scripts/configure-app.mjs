// Applies manifest.json to the Discord app: description, tags, icon, install settings, endpoint
// URLs and slash commands. Safe to run again; each run replaces the previous settings.
//   DISCORD_BOT_TOKEN=... npm run configure            (add -- --dry-run to only print)
// Deploy the Worker first: Discord calls both endpoint URLs before it accepts them.
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const { application, commands } = JSON.parse(read('manifest.json'));

if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ application, commands }, null, 2));
  process.exit(0);
}

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) {
  console.error('Set DISCORD_BOT_TOKEN (Developer Portal > Bot > Reset Token). It is only used here, never deployed.');
  process.exit(1);
}
const base = process.env.DISCORD_API_BASE ?? 'https://discord.com/api/v10';

async function api(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (https://stalkchain.com, 0.1.0)' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error(`${method} ${path} failed: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  return res.json();
}

const icon = `data:image/png;base64,${read('listing/icon-1024.png').toString('base64')}`;
const app = await api('PATCH', '/applications/@me', { ...application, icon });
console.log(`Updated ${app.name} (${app.id})`);
const registered = await api('PUT', `/applications/${app.id}/commands`, commands);
for (const c of registered) console.log(`Registered /${c.name}: ${(c.options ?? []).map((o) => o.name).join(', ')}`);
