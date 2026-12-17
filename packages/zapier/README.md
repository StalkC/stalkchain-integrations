<p align="center"><a href="https://stalkchain.com"><img src="https://raw.githubusercontent.com/StalkC/stalkchain-plugin/main/assets/logo.png" width="96" alt="StalkChain"></a></p>

# StalkChain for Zapier

A [Zapier Platform CLI](https://docs.zapier.com/platform/build-cli/overview) integration for [StalkChain](https://stalkchain.com), the read-only crypto research API. It never trades or moves funds.

## What it does

| Type | Name | StalkChain tool |
| --- | --- | --- |
| Trigger (polling) | New Multi-Trader Entry | `stalkchain_fomo_multi_trader_entries`, deduplicated per token + chain |
| Search | Token Safety Check | `stalkchain_token_onchain` |
| Search | Find Wallet Portfolio | `stalkchain_wallet_portfolio` |
| Search | Find Trader Report | `stalkchain_fomo_trader_report` |
| Action | Run Any Tool | any tool, picked from `GET /api/v1/tools`, JSON arguments |
| Action | Create Price Alert | `stalkchain_alert_create` (price above / below, email or webhook) |

Authentication is an API key (`sc_...`) from <https://data.stalkchain.com/dashboard>, tested against `GET /api/v1/me`.

## Develop

```bash
npm install                        # from the repo root
npm test -w packages/zapier        # jest + nock, no network
cd packages/zapier && npx zapier-platform-cli validate
```

## Publish (needs the StalkChain Zapier account)

```bash
npm install -g zapier-platform-cli
cd packages/zapier
zapier login
zapier register "StalkChain"       # first time only: creates the integration and .zapierapprc
zapier push
```

Then in the [Zapier developer platform](https://developer.zapier.com): add the logo (512x512 PNG, `make/logo.png` in this repo works), homepage https://stalkchain.com, privacy https://data.stalkchain.com/privacy, terms https://data.stalkchain.com/terms, support support@stalkchain.com, and submit for public review under **Publishing**.

## Links

[StalkChain](https://stalkchain.com) · [API docs](https://data.stalkchain.com/docs) · [OpenAPI](https://data.stalkchain.com/api/v1/openapi.json) · support@stalkchain.com

MIT licensed.
