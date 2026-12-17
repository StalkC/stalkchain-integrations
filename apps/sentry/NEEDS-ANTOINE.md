# Needs Antoine: StalkChain for Sentry

Steps only you can do (Sentry and Cloudflare sign-ins, secrets, the publish request). Everything else is in this folder.

1. **Deploy the worker (Cloudflare).** In `apps/sentry`:
   ```bash
   npm ci
   npx wrangler login
   npx wrangler kv namespace create STORE
   ```
   Paste the printed id into `wrangler.toml` (`[[kv_namespaces]] id`). Then `npx wrangler deploy` once to get the URL (e.g. `https://stalkchain-sentry.<subdomain>.workers.dev`, or a custom domain such as `sentry.stalkchain.com`), set `PUBLIC_URL` in `wrangler.toml` to it, and keep going. Check `https://<worker>/health` returns `{"ok":true}`.

2. **Generate the encryption key** and store it (do not lose it: losing it means every org must re-enter its StalkChain key):
   ```bash
   openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY
   ```

3. **Create the Sentry public integration** while signed in to the StalkChain Sentry organization (owner or manager role): https://sentry.io/orgredirect/organizations/:orgslug/settings/developer-settings/ → **Create New Integration** → **Public Integration**.
   - Name: `StalkChain`
   - Author: `StalkChain`
   - Webhook URL: `https://<worker>/webhook`
   - Redirect URL: `https://<worker>/setup`
   - Verify Install: **on**
   - Alert Rule Action: **on**
   - Overview: paste "Long description" from `listing/listing.md`
   - Schema: paste the whole of `schema.json`
   - Permissions: **Issue & Event: Read & Write**. Leave Project, Team, Release, Distribution, Organization and Member at **No Access**.
   - Webhooks: tick **issue** (installation webhooks are always on). Leave error and comment unticked.
   - Save. Then upload the **logo** `listing/logo-512.png` and the **icon** `listing/icon-512.png` on the integration page (Sentry refuses the publish request without both, because the integration has UI components).

4. **Give the worker the Sentry credentials** (integration page → Credentials):
   ```bash
   npx wrangler secret put SENTRY_CLIENT_ID
   npx wrangler secret put SENTRY_CLIENT_SECRET
   ```
   Set `SENTRY_APP_SLUG` in `wrangler.toml` to the slug Sentry shows (probably `stalkchain`), then `npx wrangler deploy` again.

5. **Install it in your own Sentry org and test end to end** (an unpublished integration is installable only by the org that created it):
   - Settings → Integrations → StalkChain → Install → approve permissions. You land on `https://<worker>/setup`: paste a StalkChain API key from https://data.stalkchain.com/dashboard, Save. **Bookmark the settings link** shown on the success page.
   - Send a test error from any project with `Sentry.setTag("token.mint", "<a Solana mint>")` and `Sentry.setTag("wallet", "<a wallet>")`. Within a few seconds the new issue gets a "StalkChain on-chain context" comment.
   - On that issue: Link Issue → StalkChain → Create. A `StalkChain#…` link appears and opens the report page.
   - Alerts → Create Alert → Issues → action "Send a notification via StalkChain" (shown as **StalkChain: add on-chain context**), pick "Tokens, deployer and wallets", save. Trigger it once.
   - Each real check spends credits on that key (about 1,250 per token, up to 1,500 for wallets).

6. **Record the setup video** (required by the publish form): install → paste key → issue gets the comment → Link Issue → alert action. Upload it unlisted (YouTube or Loom) and keep the URL.

7. **Request publication**: Settings → Developer Settings → StalkChain → **Publish**. Paste the answers from `listing/publish-request.md` (description, one-liner, category **Debugging**, docs link, support email `support@stalkchain.com`, the video URL). Sentry's stated review time is about 4 weeks; they email the integration's owner with any changes.

8. **Optional docs page**: the publish form asks for a documentation link. Until a page exists on stalkchain.com, use this README on GitHub: https://github.com/StalkC/stalkchain-integrations/tree/main/apps/sentry (after this PR merges).
