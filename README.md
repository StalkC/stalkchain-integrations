<p align="center"><a href="https://stalkchain.com"><img src="https://raw.githubusercontent.com/StalkC/stalkchain-plugin/main/assets/logo.png" width="96" alt="StalkChain"></a></p>

# StalkChain integrations

Official integrations for [StalkChain](https://stalkchain.com), read-only crypto research for people and AI agents:
Solana token safety checks, wallet portfolios across 7 chains, smart-money trader leaderboards and reports, tokens several
tracked traders buy at once, and price or smart-money alerts. StalkChain never trades or moves funds.

Every package calls the same REST API: `POST https://data.stalkchain.com/api/v1/tools/<tool>` with
`Authorization: Bearer sc_...` ([get a key](https://data.stalkchain.com/dashboard), [docs](https://data.stalkchain.com/docs)).

| Package | What it is | Marketplace | Install |
| --- | --- | --- | --- |
| [`packages/cli`](packages/cli) | `stalkchain` CLI + zero-dependency Node SDK | npm | `npm install -g stalkchain` |
| [`packages/n8n-nodes-stalkchain`](packages/n8n-nodes-stalkchain) | n8n community node (6 operations, AI-agent tool ready) | n8n community nodes | n8n > Settings > Community Nodes > `n8n-nodes-stalkchain` |
| [`packages/zapier`](packages/zapier) | Zapier Platform CLI app (1 trigger, 3 searches, 2 actions) | Zapier App Directory | Search "StalkChain" in Zapier once published |
| [`make`](make) | Make custom app definition (connection, 7 modules, RPC) | Make app directory | Import via the Make developer portal ([steps](make/README.md)) |
| [`openapi`](openapi) | OpenAPI 3.1 spec + Postman collection | Postman API Network, RapidAPI, Pabbly Connect, Albato, Pipedream | Import `openapi/openapi.json` or the Postman collection |
| [`apps/notion`](apps/notion) | Public Notion integration: live StalkChain watchlist and trader report databases | Notion Marketplace | Not published yet ([owner steps](apps/notion/NEEDS-ANTOINE.md)) |
| [`apps/canva`](apps/canva) | Canva app: insert live token or trader stat cards into designs | Canva Apps Marketplace | Not published yet ([owner steps](apps/canva/NEEDS-ANTOINE.md)) |
| [`apps/asana`](apps/asana) | Asana app components: live token/trader widget, research and alert rule actions | Asana app directory | Not published yet ([owner steps](apps/asana/NEEDS-ANTOINE.md)) |
| [`apps/airtable`](apps/airtable) | Airtable extension: enrich a table of token mints or wallets | Airtable Marketplace | Not published yet ([owner steps](apps/airtable/NEEDS-ANTOINE.md)) |
| [`apps/linear`](apps/linear) | Linear OAuth app: StalkChain alerts to issues, research on mentioned tokens | Linear integration directory | Not published yet ([owner steps](apps/linear/NEEDS-ANTOINE.md)) |
| [`apps/sentry`](apps/sentry) | Sentry integration: on-chain context for errors that carry a token or wallet | Sentry integrations | Not published yet ([owner steps](apps/sentry/NEEDS-ANTOINE.md)) |
| [`apps/emdash`](apps/emdash) | EmDash plugin: live token and trader cards in posts | EmDash plugin registry | Not published yet ([owner steps](apps/emdash/NEEDS-ANTOINE.md)) |
| [`apps/slack`](apps/slack) | Slack app: slash commands, link unfurls, alerts to a channel | Slack Marketplace (after 10 active workspaces) | Not published yet ([owner steps](apps/slack/NEEDS-ANTOINE.md)) |
| [`apps/discord`](apps/discord) | Discord app: token, wallet, trader and smart-money slash commands | Discord App Directory | Not published yet ([owner steps](apps/discord/NEEDS-ANTOINE.md)) |

The MCP server for Claude, ChatGPT, Cursor and other AI clients lives at `https://data.stalkchain.com/mcp`
(see [stalkchain-plugin](https://github.com/StalkC/stalkchain-plugin)).

## Quick start

```bash
npm install -g stalkchain
stalkchain login
stalkchain token DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
stalkchain leaderboard --window 7d --limit 10
```

## Develop

npm workspaces (Node 20+):

```bash
npm install
npm run build     # cli (tsc) + n8n node (n8n-node build)
npm test          # vitest, node:test, jest + nock; no network
npm run lint      # n8n community node linter
```

## Links

- Website: <https://stalkchain.com>
- API docs: <https://data.stalkchain.com/docs> · OpenAPI: <https://data.stalkchain.com/api/v1/openapi.json>
- Privacy: <https://data.stalkchain.com/privacy> · Terms: <https://data.stalkchain.com/terms>
- Support: support@stalkchain.com

MIT licensed.
