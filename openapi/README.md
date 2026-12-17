# StalkChain OpenAPI spec and Postman collection

- `openapi.json`: OpenAPI 3.1 spec of the [StalkChain](https://stalkchain.com) Data API (130 paths), copied from
  <https://data.stalkchain.com/api/v1/openapi.json>. The live URL is always the source of truth.
- `stalkchain.postman_collection.json`: Postman v2.1 collection generated from it (255 requests), with bearer auth
  set at collection level from the `bearerToken` variable.

Auth for every paid call: `Authorization: Bearer sc_...` with a key from <https://data.stalkchain.com/dashboard>.
`GET /api/v1/catalog/search?q=...` and `POST /api/v1/quote` are free and need no key.

## Postman

1. Postman > **Import** > pick `stalkchain.postman_collection.json` (or paste the raw GitHub URL).
2. Open the collection > **Variables** > set `bearerToken` to your `sc_...` key. `baseUrl` is `https://data.stalkchain.com`.
3. Try **v1 > me > Caller balance and usage**, then any tool under **v1 > tools**.

To list it publicly: create a public workspace named StalkChain on postman.com, import the collection, then
**Share > Publish to the Postman API Network** (category: Financial Services / Data & Analytics, website https://stalkchain.com).

## RapidAPI

1. <https://rapidapi.com/provider> > **Add API Project** > name `StalkChain`, category *Financial* or *Data*.
2. **Definition > Import** > OpenAPI > upload `openapi.json` (or the live URL above).
3. **Gateway**: base URL `https://data.stalkchain.com`. RapidAPI forwards its own `X-RapidAPI-*` headers, so for a
   pass-through listing add a fixed `Authorization: Bearer sc_<rapidapi-service-key>` transformation header with a
   dedicated key, and price plans in RapidAPI.
4. **Hub listing**: logo <https://raw.githubusercontent.com/StalkC/stalkchain-plugin/main/assets/logo.png>, website
   https://stalkchain.com, docs https://data.stalkchain.com/docs, terms https://data.stalkchain.com/terms. Make it public.

## Other OpenAPI importers

Pabbly Connect, Albato, Pipedream, Retool, Postman Flows, Insomnia, Bruno and API directories (APIs.guru, apitracker)
import the same `openapi.json`. Use HTTP bearer auth with the `sc_...` key.

## Regenerate

```bash
curl -sS https://data.stalkchain.com/api/v1/openapi.json -o openapi.json
npx openapi-to-postmanv2 -s openapi.json -o stalkchain.postman_collection.json -p
node postprocess-postman.mjs
```
