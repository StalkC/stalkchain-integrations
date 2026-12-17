1. Install **StalkChain token card** from the plugin registry and approve its access (network requests to `data.stalkchain.com`, one public read-only route).
2. Create an API key at https://data.stalkchain.com/dashboard and paste it into **Plugins → StalkChain token card → Settings → StalkChain API key**.
3. Open **StalkChain cards** in the admin, choose *Solana token* or *Tracked trader*, enter the mint address or handle and click **Preview and add card**.
4. Paste the shortcode it shows, for example `[stalkchain token="DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"]`, into any post.
5. Let your theme render the cards (one time):
   - **Any theme:** copy `snippets/stalkchain-cards.js` from the plugin source into your site's `public/` folder and add `<script type="module" src="/stalkchain-cards.js"></script>` to your post layout. It swaps shortcodes inside `<article>` for live cards.
   - **Astro components:** copy `snippets/StalkChainCard.astro` and use `<StalkChainCard kind="token" id="<mint>" />` for server-rendered cards.

Both read `GET /_emdash/api/plugins/stalkchain-token-card/card?kind=token&id=<mint>` on your own site, which returns the card as escaped HTML plus JSON data.
