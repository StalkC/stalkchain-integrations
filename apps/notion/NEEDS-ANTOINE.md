# Needs Antoine: StalkChain for Notion

Only you can do these steps: they need your Notion, Cloudflare and StalkChain sign-ins.

1. **Create the public connection.**
   - Go to https://app.notion.com/developers/connections, then **New connection**.
   - Name: `StalkChain`.
   - Authentication: **OAuth**.
   - Installable in: **Any workspace**. This can't be changed later, and only "Any workspace" can be listed.
   - The workspace you create it in becomes the development workspace, and that can't be changed either.
2. **Configure it.**
   - Redirect URI: `https://notion.stalkchain.com/oauth/callback`. If you won't use the custom domain, use the workers.dev URL from step 4 instead.
   - Capabilities: Read, Update and Insert content. No comments. User information: **No user information**.
   - Logo: `listing/icon-512.png`.
   - Website: https://stalkchain.com. Privacy: https://data.stalkchain.com/privacy. Terms: https://data.stalkchain.com/terms. Support: support@stalkchain.com. Fill these if the form asks for them.
   - Copy the **OAuth client ID** and **client secret**.
3. **Optional: install template.**
   - Make a public Notion page, for example "StalkChain research".
   - Paste its URL into **Notion URL for optional template**.
   - On install, Notion duplicates it and the worker builds both databases inside it, so the user skips the "pick a page" step.
4. **Deploy the worker.** In `apps/notion` (this repo):
   ```bash
   npm ci
   npx wrangler login
   npx wrangler kv namespace create INSTALLS
   ```
   - Paste the printed id into `wrangler.toml` (`REPLACE_WITH_KV_NAMESPACE_ID`). Commit it; the id is not a secret.
   - Then set the secrets and deploy:
   ```bash
   npx wrangler secret put NOTION_CLIENT_ID
   npx wrangler secret put NOTION_CLIENT_SECRET
   openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY
   npx wrangler deploy
   ```
5. **Domain.**
   - In Cloudflare go to Workers & Pages → `stalkchain-notion` → Settings → Domains & Routes → **Add Custom Domain** → `notion.stalkchain.com`. This needs stalkchain.com to be a zone in your Cloudflare account.
   - If it isn't, set `PUBLIC_URL` in `wrangler.toml` to the workers.dev URL, redeploy, and update the redirect URI from step 2.
6. **End-to-end test.**
   - Open https://notion.stalkchain.com/oauth/start, approve, and share a test page.
   - Paste a StalkChain key with credits.
   - Pick the page; both databases appear.
   - Tick **Refresh** on the BONK row. Within 15 minutes it fills, or click **Refresh all rows now**. That run costs 1,000 credits per token row.
   - Add a trader handle in the reports database and tick **Generate**.
7. **Real screenshots.**
   - Replace `listing/screenshots/01-watchlist.png` and `02-report.png` with real 1920×1080 captures from step 6. The current ones are HTML mock-ups with example data.
   - Notion's terms say screenshots "must meet our quality and presentation standards".
8. **Publish the listing.**
   - Developer portal → your connection → Configuration → **Publish to Marketplace**. You can also go through https://www.notion.so/profile/connections → Listings → Connections → Drafts → **Publish a connection**.
   - Copy the fields from `listing/listing.md`. Upload the icon and the 4 images, and pick the Finance category.
   - **Submit.** Notion runs a security review and answers by email in 5-10 business days. You can't edit the listing while it's in review.
9. **Check field mapping against a live answer.**
   - After step 6, open a filled row.
   - If any of Price, Holders, Tracked trader holders, Top 10 share, Organic score or Risk score stays empty while the brief text shows the number, send me one raw `stalkchain_token_due_diligence_brief` response.
   - The field names in `src/extract.ts` were picked from the OpenAPI descriptions, because `openapi.json` gives no response schema. No credits were spent while building this.
