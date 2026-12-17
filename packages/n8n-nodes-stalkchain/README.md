<p align="center"><a href="https://stalkchain.com"><img src="https://raw.githubusercontent.com/StalkC/stalkchain-plugin/main/assets/logo.png" width="96" alt="StalkChain"></a></p>

# n8n-nodes-stalkchain

An [n8n](https://n8n.io) community node for [StalkChain](https://stalkchain.com): read-only crypto research in your workflows. Check a Solana token before you touch it, value any wallet across 7 chains, follow the traders who make money, catch tokens several smart traders buy at once, and set price or smart-money alerts.

StalkChain never trades or moves funds.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Compatibility](#compatibility) · [Resources](#resources)

## Installation

Follow the [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/): in n8n open **Settings > Community Nodes > Install** and enter `n8n-nodes-stalkchain`.

Self-hosted from the command line:

```bash
cd ~/.n8n/custom && npm install n8n-nodes-stalkchain
```

## Credentials

1. Sign up at <https://data.stalkchain.com> and create an API key (starts with `sc_`) in the [dashboard](https://data.stalkchain.com/dashboard).
2. In n8n add a **StalkChain API** credential and paste the key.
3. n8n tests it against `GET /api/v1/me`, which also shows your balance.

## Operations

| Resource | Operation | StalkChain tool |
| --- | --- | --- |
| Token | Safety Check | `stalkchain_token_onchain`: total holders, LP burn, mint/freeze authority, top-10 and dev share, snipers, insiders, risk score |
| Wallet | Get Portfolio | `stalkchain_wallet_portfolio`: holdings and USD value of any EVM or Solana address |
| Trader | Get Leaderboard | `stalkchain_fomo_leaderboard`: top traders by PnL for 24h / 7d / 30d / all |
| Trader | Get Multi-Trader Entries | `stalkchain_fomo_multi_trader_entries`: tokens several tracked traders entered in the same window |
| Alert | Create | `stalkchain_alert_create`: price above/below, smart-money buy, insider and liquidity alerts by email or webhook |
| Tool | Run | Any of the 125+ tools. The tool list loads from `GET /api/v1/tools`; pass arguments as JSON |

The node is marked `usableAsTool`, so AI Agent nodes can call it too.

Example: a Schedule Trigger every 10 minutes into **Trader > Get Multi-Trader Entries** (min traders 3, window 15 min) into Telegram.

## Compatibility

Built with `@n8n/node-cli` 1.6 and n8n-workflow 3. Tested against n8n 1.x.

## Development

```bash
npm install          # from the repo root
npm run build -w packages/n8n-nodes-stalkchain
npm test  -w packages/n8n-nodes-stalkchain
npm run lint -w packages/n8n-nodes-stalkchain
npm run dev  -w packages/n8n-nodes-stalkchain   # runs n8n with the node loaded
```

## Resources

- [StalkChain](https://stalkchain.com) · [API docs](https://data.stalkchain.com/docs) · [OpenAPI](https://data.stalkchain.com/api/v1/openapi.json)
- [n8n community nodes docs](https://docs.n8n.io/integrations/#community-nodes)
- Privacy: <https://data.stalkchain.com/privacy> · Terms: <https://data.stalkchain.com/terms> · Support: support@stalkchain.com

MIT licensed.
