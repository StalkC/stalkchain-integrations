# NEEDS ANTOINE: StalkChain for Slack

**The one remaining blocker for the Slack Marketplace is installs: Slack only accepts a Marketplace submission once the app is installed in at least 10 active workspaces** (a workspace counts as active if it used the app in the past 28 days; sandbox workspaces do not count). The code, manifest and listing are ready. Everything below needs your logins.

## A. Deploy the Worker (about 15 minutes)

1. `cd apps/slack && npm ci && npx wrangler login` (Cloudflare account that owns stalkchain.com).
2. Create the three KV namespaces and paste each printed `id` into `wrangler.toml` (replace the `REPLACE_WITH_…` values):
   ```sh
   npx wrangler kv namespace create SLACK_INSTALLATIONS
   npx wrangler kv namespace create SLACK_OAUTH_STATES
   npx wrangler kv namespace create TEAM_SETTINGS
   ```
3. Generate and store the encryption key (keep it; changing it later forces every workspace to reconnect):
   `openssl rand -base64 32 | npx wrangler secret put SETTINGS_ENCRYPTION_KEY`
4. `npm run deploy`. Then in the Cloudflare dashboard → Workers & Pages → `stalkchain-slack` → Settings → Domains & Routes → **Add Custom Domain** `slack.stalkchain.com`. (If you'd rather use the `*.workers.dev` URL, replace `slack.stalkchain.com` everywhere in `manifest.yaml`; `npm run lint` checks every URL uses one host.)
5. Check: `curl https://slack.stalkchain.com/health` prints `ok`.

## B. Create the Slack app (about 10 minutes)

6. Go to https://api.slack.com/apps → **Create New App** → **From a manifest** → pick a workspace you own → paste `manifest.yaml` → Create.
7. **Basic Information** → App Credentials. Store the three values as Worker secrets:
   ```sh
   npx wrangler secret put SLACK_CLIENT_ID
   npx wrangler secret put SLACK_CLIENT_SECRET
   npx wrangler secret put SLACK_SIGNING_SECRET
   ```
8. **Basic Information** → Display Information: upload `listing/icon-512.png`.
9. **Event Subscriptions**: the Request URL should show *Verified*. If not, click Retry (the Worker must be deployed with the signing secret first).
10. **Manage Distribution** → tick the checklist (remove hard-coded information: none in this app) → **Activate Public Distribution**.
11. Install it in your own workspace via https://slack.stalkchain.com/slack/install. Open the StalkChain app → **Home** → **Connect API key**, paste a key from https://data.stalkchain.com/dashboard, pick an alerts channel, Save. Try `/stalkchain help`, a token, a trader, a wallet, and paste a Solscan token link. Create one price alert on StalkChain (e.g. `stalkchain_alert_create`) and check it lands in the channel within 5 minutes of firing.

## C. Get to 10 active workspaces (the blocker)

12. Give the install link https://slack.stalkchain.com/ (or the direct link `/slack/install`) to people who already use StalkChain and Slack. Best first targets:
    - StalkChain Data users who already send alerts to a **Slack webhook** (`stalkchain_alert_create` with a Slack webhook URL): they get the same alerts plus lookups, with no webhook to manage.
    - API customers and partners with team workspaces (trading desks, research groups, communities that run on Slack).
    - Your own and your team's workspaces (each real, non-sandbox workspace that uses the app counts).
    Ask each to connect their own key and run at least one command; a workspace only counts if it used the app in the last 28 days.
13. Optional: add an "Add to Slack" button on data.stalkchain.com (dashboard and integrations page) pointing to `https://slack.stalkchain.com/slack/install`.
14. Track progress at https://api.slack.com/apps → StalkChain → **Manage Distribution** / install counts. When it shows 10 or more active workspaces, go to D.

## D. Submit to the Slack Marketplace

15. https://api.slack.com/apps → StalkChain → **Submit to Slack Marketplace**. Copy every field from `listing/listing.md` (most are already filled from the manifest): short and long description, categories, pricing, landing/direct-install/support/privacy URLs, scope justifications, data-handling answers.
16. Screenshots: upload `listing/screenshots/1…6.png` (1600×1000). Slack's guide asks to "show your production app in action", so after step 11 you can replace them with real captures from your workspace (same 1600×1000 size). Optional: a 30–90 s public YouTube demo with captions.
17. Reviewer access: create a dedicated StalkChain key with enough credits for review (a few thousand credits), paste it only into the submission form's test-instructions field (never in git), and set one price alert on it that will fire during review.
18. Confirm the pricing label: the manifest says "Free and paid plans available" (the app is free; data uses StalkChain credits with $5 free on signup). Change it in the submission form if you prefer "Included with service subscription".
19. Submit, then answer Slack's review emails (usually a few weeks; they may run a security review).
