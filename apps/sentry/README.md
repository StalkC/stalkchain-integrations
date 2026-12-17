# StalkChain for Sentry

A Sentry **public integration** (Sentry integration platform: webhooks + UI components) that runs on a Cloudflare Worker.

When a Sentry issue's event carries a Solana token mint or wallet address, StalkChain adds on-chain context to the issue as a comment, so a developer can tell at a glance whether a failure was caused by the token or wallet rather than their code:

- **Token**: safety (freeze and mint authority, rugged flag, top-10 concentration, risk score), quality (verified, organic vs wash volume), liquidity (executable sell depth and price impact), and optionally the deployer's launch history (serial rugger check).
- **Wallet**: age (first seen), who funded it, how much, and whether it was funded through a single-use hop wallet.

Example: `TransactionError: custom program error: 0x11 (AccountFrozen)` on `/api/swap`, tagged `token.mint=7GCi…`. The StalkChain comment says *Freeze authority is live: the issuer can freeze token accounts*, and that a $1K sell moves the price 23%. The bug is the token, not the swap code.

Every check runs on the installing organization's **own** StalkChain API key (stored encrypted per Sentry installation). StalkChain is read-only research data: the integration never calls trading or agent tools.

## Where it shows up in Sentry

| Surface | Sentry feature | What happens |
|---|---|---|
| New issues | `issue.created` webhook | Reads the issue's latest event, finds mints and wallets, comments on the issue (on by default, can be turned off). |
| Alert rules | `alert-rule-action` UI component + `event_alert` webhook | Add the action **StalkChain: add on-chain context** to any issue alert rule. Pick what to check (tokens, deployer, wallets). When the rule fires, the issue gets the comment. |
| Issue page | `issue-link` UI component | **Link Issue → StalkChain**. *Create* checks the addresses found on the issue; *Link* checks an address you paste. Sentry shows the link (`StalkChain#7GCi…W2hr`) to a hosted report page. |

`stacktrace-link` is not used: a file and line number carry no on-chain meaning.

## Where addresses are found

In this order (first 3 by default, configurable up to 10):

1. **Tags**: keys ending in `mint`, `token`, `token_address`, `coin`, `ca` → token; `wallet`, `owner`, `signer`, `payer`, `pubkey`, `public_key`, `authority`, `trader` → wallet. Example: `Sentry.setTag("token.mint", mint)`, `Sentry.setTag("wallet", publicKey.toBase58())`.
2. **Contexts** (`Sentry.setContext("trade", { inputMint, signer })`), same key rules, nested up to 3 levels.
3. **Extra** data, then `user.id` / `user.username` when it is a Solana address (treated as a wallet).
4. Optional: bare addresses in **exception messages** (off by default). An address the router does not know as a token is checked as a wallet.
5. Custom keys: `order.asset=token, buyer=wallet` in settings or in the alert action.

System programs, wrapped SOL, USDC and USDT are ignored. Hex ids (event ids, hashes) are never mistaken for addresses.

## Credits (charged to the user's key)

| Check | StalkChain tools | Credits |
|---|---|---|
| Token (default) | `stalkchain_token_onchain` + `stalkchain_token_quality` + `stalkchain_token_liquidity` | 1,250 |
| Deployer history (opt-in) | `stalkchain_token_deployer` | 1,500 |
| Wallets (on by default) | `stalkchain_wallet_funding` (one call for all wallets on the issue) | up to 1,500 |

Answers are cached 15 minutes per installation and sent with an `Idempotency-Key`, so repeats are free. Each issue is commented on once per set of addresses per 24 hours (Sentry retries and repeat alerts do not spend twice).

## Endpoints

| Route | Who calls it | Auth |
|---|---|---|
| `GET /setup` | Sentry install redirect (`code`, `installationId`, `orgSlug`) | grant code exchanged with Sentry |
| `GET/POST /settings` | the user (secret settings link) | per-installation token, stored hashed |
| `POST /webhook` | Sentry webhooks: `installation`, `issue`, `event_alert` | `Sentry-Hook-Signature` (HMAC-SHA256 of the raw body, client secret) |
| `POST /sentry/alert-action` | alert action settings validation | `Sentry-App-Signature` |
| `POST /sentry/issue-link/create`, `/link` | Link Issue modal | `Sentry-App-Signature` |
| `GET /r/<id>` | the report page an issue link opens | 128-bit random id, 30-day expiry |

Sentry API calls: grant exchange and JWT token refresh (`/api/0/sentry-app-installations/{id}/authorizations/`), verify install, latest issue event, and `POST /api/0/organizations/{org}/issues/{id}/notes/`. Tokens last eight hours and are refreshed with the recommended `jwt-bearer` grant. The region host (sentry.io, de.sentry.io) is taken from webhook URLs.

## Sentry integration settings

Create it at **Settings → Developer Settings → Custom Integrations → New Public Integration** (the full list of values is in [NEEDS-ANTOINE.md](NEEDS-ANTOINE.md)):

- Webhook URL: `https://<worker>/webhook` · Redirect URL: `https://<worker>/setup` · Verify Install: on · Alert Rule Action: on
- Permissions: **Issue & Event: Read & Write** (read the latest event, add comments). Nothing else.
- Webhooks: **issue** (and installation, always on).
- Schema: paste [`schema.json`](schema.json). It is validated in tests against Sentry's own JSON schema (`test/fixtures/sentry-ui-schema.json`, from `getsentry/sentry` `src/sentry/sentry_apps/api/parsers/schema.py`).
- Logo `listing/logo-512.png`, icon `listing/icon-512.png` (black and transparent RGBA, required because the integration has UI components).

## Environment

| Name | Kind | Value |
|---|---|---|
| `SENTRY_CLIENT_ID`, `SENTRY_CLIENT_SECRET` | secret | from the integration's Credentials section |
| `ENCRYPTION_KEY` | secret | `openssl rand -base64 32`; seals StalkChain keys (AES-256-GCM) |
| `PUBLIC_URL` | var | the worker's public origin |
| `SENTRY_URL` | var | `https://sentry.io` |
| `SENTRY_APP_SLUG` | var | the slug Sentry assigns (for the install link on `/`) |
| `STALKCHAIN_BASE_URL` | var | `https://data.stalkchain.com` |
| `STORE` | KV binding | installations, cache, dedupe marks, report pages |

## Develop, test, deploy

```bash
npm ci
npm run build     # tsc + wrangler deploy --dry-run (bundles the worker)
npm test          # vitest: signatures, extraction, enrichment, every handler with mocked fetch
npm run lint
npm run screenshots   # listing/screenshots from the real render code, headless Chrome

npx wrangler login
npx wrangler kv namespace create STORE     # paste the id into wrangler.toml
npx wrangler secret put SENTRY_CLIENT_ID
npx wrangler secret put SENTRY_CLIENT_SECRET
npx wrangler secret put ENCRYPTION_KEY
npx wrangler deploy
```

Tests never call StalkChain or Sentry: every `fetch` is mocked, and the suite asserts that each StalkChain call carries the user's key and is a read-only research tool.

For local runs, put the three secrets in `.dev.vars` (git-ignored) and `npx wrangler dev`.

## Uninstall

`installation.deleted` deletes the installation record (Sentry tokens and the encrypted StalkChain key) at once. Cached answers expire within 15 minutes, dedupe marks within 24 hours, report pages within 30 days.

## Support

https://stalkchain.com · support@stalkchain.com · Privacy https://data.stalkchain.com/privacy · Terms https://data.stalkchain.com/terms
