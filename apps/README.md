# Marketplace apps

Each folder here is a standalone app for one marketplace (Notion, Canva, Asana, Airtable, Linear, Sentry, EmDash, Slack, Discord). Each has its own `package.json` and `package-lock.json`, its own README with setup, deploy and listing steps, and its listing copy in `listing/`.

CI runs `npm ci`, `npm run build`, `npm test` and `npm run lint` in every folder.
