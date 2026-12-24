# Marketplace build specs

Every app marketplace on StalkChain's listing plan, with what each listing needs, what this repo already has and the step only the account owner can do. Built packages and apps are linked; each app folder has a NEEDS-ANTOINE.md with the console, deploy and submission steps that need the StalkChain owner's login.

All of them call the same REST API: `POST https://data.stalkchain.com/api/v1/tools/<tool>` with `Authorization: Bearer sc_...`. StalkChain is read-only crypto research and never trades.

| Marketplace | Status in this repo | Owner step |
|---|---|---|
| npm | built: [`packages/cli`](../packages/cli) | `npm login && npm publish -w packages/cli` |
| n8n community nodes | built: [`packages/n8n-nodes-stalkchain`](../packages/n8n-nodes-stalkchain) | Set an `NPM_TOKEN` secret (or npm Trusted Publishing), push tag `n8n-nodes-stalkchain-v0.1.0`, then submit for verification at https://docs.n8n.io/integrations/creating-nodes/deploy/submit-community-nodes/ |
| Zapier | built: [`packages/zapier`](../packages/zapier) | `zapier login && zapier register "StalkChain" && zapier push`, then submit for public review |
| Make | built: [`make/`](../make) | Create the app in the Make developer portal, import the JSON, test, request verification |
| Activepieces | piece in PR activepieces/activepieces#18450 | Sign the CLA on the PR. If the bot closes it, ask maintainers for `keep-open` |
| Postman API Network | built: [`openapi/`](../openapi) collection | Create a public team workspace "StalkChain", import the collection, set the Website field to https://stalkchain.com, publish |
| RapidAPI | built: [`openapi/openapi.json`](../openapi) | RapidAPI Provider dashboard → Add API → import OpenAPI; base URL https://data.stalkchain.com; header auth `Authorization` |
| Pabbly Connect | uses [`openapi/`](../openapi) | Pabbly app builder needs a Pabbly developer login. Recreate the 5 actions from the OpenAPI there |
| Albato | uses [`openapi/`](../openapi) | Albato app builder (apps.albato.com) needs a developer login. Import from OpenAPI |
| Raycast Store | extension in PR raycast/extensions#35381 | Set `author` to the real Raycast username, add screenshots, test with a key |
| Notion Marketplace | built: [`apps/notion`](../apps/notion) (#2) | [NEEDS-ANTOINE](../apps/notion/NEEDS-ANTOINE.md): create the public connection, deploy the worker, submit |
| Canva Apps Marketplace | built: [`apps/canva`](../apps/canva) (#6) | [NEEDS-ANTOINE](../apps/canva/NEEDS-ANTOINE.md): create the Canva app, deploy the auth worker, upload bundle, submit |
| Asana app directory | built: [`apps/asana`](../apps/asana) (#7) | [NEEDS-ANTOINE](../apps/asana/NEEDS-ANTOINE.md): create the Asana app, deploy, enter component URLs, screencast, submit |
| Airtable Marketplace | built: [`apps/airtable`](../apps/airtable) (#5) | [NEEDS-ANTOINE](../apps/airtable/NEEDS-ANTOINE.md): token, demo base, `block release`, video, `block submit` |
| Linear integration directory | built: [`apps/linear`](../apps/linear) (#3) | [NEEDS-ANTOINE](../apps/linear/NEEDS-ANTOINE.md): deploy, create OAuth app, directory form + email assets |
| Sentry integrations | built: [`apps/sentry`](../apps/sentry) (#8) | [NEEDS-ANTOINE](../apps/sentry/NEEDS-ANTOINE.md): deploy, create public integration, video, Publish (~4 weeks review) |
| Cloudflare EmDash plugins | built: [`apps/emdash`](../apps/emdash) (#4) | [NEEDS-ANTOINE](../apps/emdash/NEEDS-ANTOINE.md): Atmosphere account, `emdash-plugin login`, set publisher DID, publish |
| Slack Marketplace | built: [`apps/slack`](../apps/slack) (#9) | [NEEDS-ANTOINE](../apps/slack/NEEDS-ANTOINE.md): deploy, create app from manifest, then reach 10 active workspaces before Slack accepts a submission |
| Discord App Directory | built: [`apps/discord`](../apps/discord) (#11) | [NEEDS-ANTOINE](../apps/discord/NEEDS-ANTOINE.md): update the privacy policy, create the app, deploy, register commands, verify identity, link a Community server, enable Discovery |

## On hold (not built, by Antoine's decision 2026-12-17)

### Figma Community (plugin or widget)
- Widget dropping token or trader stat cards into Figma or FigJam. Publishing needs a Figma account with 2FA.

### Supabase Catalogue (Partner integrations)
- Edge-function template plus OAuth integration syncing StalkChain data into a Supabase table. Needs a Supabase OAuth app and partner application.

### Basecamp integrations
- Listed by PR basecamp/bc-integrations#314 (the StalkChain Research bot for Basecamp Chat), waiting for review.
