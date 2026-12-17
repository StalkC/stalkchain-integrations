# Marketplace build specs

Every app marketplace on StalkChain's listing plan, with what each listing needs, what this repo already has and the step only the account owner can do. Packages that already exist are linked. The rest are specs: each needs an app registered in that platform's developer console (which needs the StalkChain owner's login) before it can be built and tested end to end.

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

## Specs (not built yet: each needs a developer-console app first)

### Notion Marketplace (integration)
- **Use:** "Save StalkChain research to Notion". A public Notion integration (OAuth) that writes token safety checks, trader reports and watchlist snapshots into a Notion database the user picks.
- **Needs:** a public integration created at https://www.notion.so/profile/integrations (owner login), an OAuth callback hosted on data.stalkchain.com, a privacy policy and terms (exist), and a listing submission in Notion's marketplace form.
- **Build:** about 1 day. OAuth route + "export to Notion" button on data.stalkchain.com reports.

### Linear integration directory
- **Use:** turn smart-money or price alerts into Linear issues for trading and research teams.
- **Needs:** a Linear OAuth app (owner login), webhook delivery target, and a listing request through Linear's integration directory form.

### Sentry integrations
- **Use:** none that is credible for StalkChain users. Sentry's integration platform is for tools that act on application errors.
- **Needs:** a Sentry public integration. Recommendation: list only if StalkChain ships a developer feature tied to errors (for example, forwarding failed API calls to the customer's Sentry). Waiting on the owner's go/no-go.

### Supabase Catalogue (Partner integrations)
- **Use:** "StalkChain → Supabase sync". An edge-function template plus an OAuth integration that keeps a Supabase table of a wallet's portfolio, trader leaderboard or alerts up to date for builders' dashboards.
- **Needs:** a Supabase OAuth app (owner's Supabase org), the template repo, and the partner application at https://supabase.com/partners/integrations.

### Airtable Marketplace (extension)
- **Use:** an Airtable extension (Blocks SDK) that adds token safety and holder data for a column of token mints.
- **Needs:** an Airtable account to `block init` and `block release`, then marketplace submission.

### Asana app directory
- **Use:** post alerts and research briefs as Asana tasks for team workflows.
- **Needs:** an Asana developer app (owner login), OAuth, and the app directory submission form.

### Canva Apps Marketplace
- **Use:** "Crypto token card" app that inserts a live token or trader card (price, holders, PnL) into a Canva design, for crypto content creators.
- **Needs:** a Canva developer account and team, an app built with the Canva Apps SDK, and Canva's review.

### Figma Community (plugin or widget)
- **Use:** a widget that drops token or trader stat cards into Figma or FigJam (for crypto designers and analysts). Figma Community links are nofollow; the value is the mention.
- **Needs:** a Figma account with 2FA to publish.

### Cloudflare EmDash plugin registry
- **Use:** a sandboxed EmDash plugin that renders a live token card block in posts (crypto blogs).
- **Needs:** publishing from the owner's own Atmosphere (AT Protocol / Bluesky) account, per https://emdashcms.com/blog/emdash-plugin-registry.

### Slack Marketplace
- **Hard requirement:** a Slack app must be installed in at least 10 active workspaces before the Marketplace accepts it. StalkChain alerts already deliver to Slack webhooks. A Slack app plus 10 real workspace installs come first.

### Basecamp integrations
- Listed by PR basecamp/bc-integrations#314 (the StalkChain Research bot for Basecamp Chat), waiting for review.
