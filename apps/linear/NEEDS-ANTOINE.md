# Needs Antoine: StalkChain for Linear

Only you can do these (sign-ins, secrets, submission). Everything else is in the PR.

1. **Create a Linear workspace to own the app** (Linear recommends a separate one so every admin can manage it): https://linear.app/join, e.g. "StalkChain". Sign in as StalkChain.
2. **Deploy the worker first, to get its URL.** In `apps/linear`:
   1. `npx wrangler login` (browser sign-in to the StalkChain Cloudflare account).
   2. `npx wrangler kv namespace create STORE` and paste the printed `id` into `wrangler.toml`.
   3. Set `PUBLIC_URL` in `wrangler.toml` to `https://stalkchain-linear.<your-subdomain>.workers.dev` (shown by `npx wrangler whoami` / the first deploy), or a custom domain such as `https://linear.stalkchain.com`.
   4. `npx wrangler secret put ENCRYPTION_KEY` with the output of `openssl rand -base64 32`, and `npx wrangler secret put SESSION_SECRET` with `openssl rand -hex 32`.
3. **Create the OAuth application:** https://linear.app/settings/api/applications/new
   - Name: StalkChain · Developer: StalkChain · Developer URL: https://stalkchain.com
   - Description: from `listing/listing.md` (tagline) · Icon: `listing/icon-color-320.png`
   - Callback URL: `<PUBLIC_URL>/oauth/callback`
   - Public: on (so other workspaces can install it)
   - Webhooks: on, URL `<PUBLIC_URL>/webhooks/linear`, resource types **Issues** and **Comments**
   - Leave client credentials off (the app uses the authorization-code flow with `actor=app`).
4. **Store the app's secrets in the worker:** `npx wrangler secret put LINEAR_CLIENT_ID`, `LINEAR_CLIENT_SECRET`, `LINEAR_WEBHOOK_SECRET` (signing secret from the app page), then `npm run deploy`.
5. **Install it on a test workspace** at `<PUBLIC_URL>/` → Add to Linear, paste a StalkChain key from https://data.stalkchain.com/dashboard, choose a team. Check:
   - an alert you create with `stalkchain_alert_create` appears as a `StalkChain` issue within 5 minutes of firing (or POST a sample to the ingest URL shown on the settings page);
   - a comment containing a Solana mint gets a StalkChain research comment (this spends up to 750 credits of that key).
6. **Optional:** replace the three showcase images in `listing/screenshots/` with captures from the live test workspace if Linear prefers real UI.
7. **Submit to the Integration Directory:** fill the form linked at https://linear.app/developers/integration-directory (https://docs.google.com/forms/d/e/1FAIpQLSdYKtml_JsVv-sXuP4_eiT-l-8K6IaoEQrxdAP_7w-mb1-hSQ/viewform) with the copy in `listing/listing.md`, and email the assets (`icon-color-320.png`, `icon-white-320.png`, `screenshots/*.png`) to integrations@linear.app. Linear says it accepts integrations "built by formal companies", so submit as StalkChain the company from a stalkchain.com address.
8. **Review:** answer Linear's follow-ups at integrations@linear.app; listing changes later go to the same address.
