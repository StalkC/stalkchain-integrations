# Canva app: steps only Antoine can do

Everything below needs a signed-in account, a secret, or a submission. Do them in order.

1. **Create the app.** Sign in at https://www.canva.com/developers/apps → **Create an app** → type **Public**, name **StalkChain**. Note the **App ID**. (Canva may ask for developer verification first: https://www.canva.dev/docs/apps/developer-verification/.)
2. **Enable the design editor intent** in the app's settings (Inside Canva). Permissions to tick (they match `canva-app.json`): `canva:design:content:read`, `canva:design:content:write`, `canva:asset:private:write`.
3. **Deploy the Worker** (from `apps/canva`):
   1. `npx wrangler@4 login`
   2. `npx wrangler@4 kv namespace create TOKENS` → paste the id into `wrangler.toml` (`REPLACE_WITH_KV_NAMESPACE_ID`).
   3. In `wrangler.toml` set `CANVA_APP_ORIGIN = "https://app-<app id in lowercase>.canva-apps.com"`.
   4. `openssl rand -base64 32 | npx wrangler@4 secret put TOKEN_ENCRYPTION_KEY`
   5. `openssl rand -hex 32` → keep this value; `npx wrangler@4 secret put OAUTH_CLIENT_SECRET` and paste it.
   6. `npm run deploy:backend` → note the URL, e.g. `https://stalkchain-canva.<subdomain>.workers.dev` (or attach a custom domain such as `canva-api.stalkchain.com`). Check `curl <url>/health` returns `{"ok":true}`.
4. **Add the auth provider**: Developer Portal → your app → **Inside Canva → Auth providers → Add provider**:
   - Provider: `stalkchain`
   - Client ID: `stalkchain-canva` (same as `OAUTH_CLIENT_ID` in `wrangler.toml`)
   - Client secret: the value from step 3.5
   - Credential transfer mode: **Headers** (default)
   - Authorization server URL: `<worker url>/oauth/authorize`
   - Token exchange URL: `<worker url>/oauth/token`
   - Revocation exchange URL: `<worker url>/oauth/revoke`
   - PKCE: **on** (required by the Worker)
   - Copy the read-only **Redirect URL** → set `ALLOWED_REDIRECT_URIS` in `wrangler.toml` to it → `npm run deploy:backend` again.
5. **Build the bundle**: in `apps/canva`, create `.env` (from `.env.template`) with `CANVA_BACKEND_HOST=<worker url>` and `CANVA_APP_ID=<app id>`, then `npm ci && npm run build`. Upload `dist/app.js` under **App source** (and `dist/messages_en.json` if the portal asks for translations).
6. **Preview and test** with your own key: **Preview** in the portal → Connect StalkChain → paste an `sc_...` key → try token `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` and trader `@ansem` → **Add as image** and **Add as editable text** → **Disconnect**. (Each token card costs 750 credits, each trader card 1,000.)
7. **Replace the screenshots** in `listing/` with real ones from the Canva editor if you want (the current ones are rendered by the app's card renderer with sample numbers).
8. **Fill the listing** (portal → **Listing details**) from `listing/listing.md`: name, short description, description, categories, icon `listing/icon.png`, featured image `listing/featured-image.png`, support URL, privacy and terms URLs.
9. **Reviewer access**: create a dedicated StalkChain API key with some credits for Canva's reviewers and paste it, with the reviewer notes from `listing/listing.md`, into the submission form.
10. **Submit for review** (https://www.canva.dev/docs/apps/submitting-apps/) and answer review feedback. Note: apps that need sign-in before any use are not eligible to be *featured* (https://www.canva.dev/docs/apps/design-guidelines/authentication/); listing is still allowed.
