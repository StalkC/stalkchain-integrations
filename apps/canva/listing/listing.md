# Canva Apps Marketplace listing: StalkChain

Written to Canva's listing guidelines (https://www.canva.dev/docs/apps/app-listing-guidelines/written-content/):
no "Canva" in the name, short description leads with a verb and has no final punctuation, description is 2-3 plain sentences without marketing claims.

| Field | Value |
|---|---|
| App name | StalkChain |
| Name inside the app / tagline | StalkChain token cards |
| Short description | Add live crypto token and trader stat cards to your designs |
| Description | Enter a Solana token address or a trader handle to get a card with live stats from StalkChain: price, 24-hour change, holders and how many tracked traders hold the token, or a trader's profit and win rate. Add the card to your design as an image or as editable text. Connect your own StalkChain API key, and each card uses data calls from your StalkChain plan. |
| Categories | Data visualization; Social media (pick the closest two the portal offers) |
| Support URL | https://stalkchain.com (support@stalkchain.com) |
| Privacy policy | https://data.stalkchain.com/privacy |
| Terms | https://data.stalkchain.com/terms |
| Developer | StalkChain |

Why "StalkChain" and not "StalkChain token cards": Canva asks for names under 10 characters and allows the full registered brand name; "StalkChain token cards" is used as the heading inside the app and in the description.

## Images (all in this folder, rendered off-screen by `render-assets.sh`)

| File | Size | Use |
|---|---|---|
| `icon.png` | 512 x 512, full bleed, opaque, no border radius | App icon |
| `featured-image.png` | 2400 x 1800 (4:3) | Featured image (editorial + contextual) |
| `screenshot-1-panel.png` | 360 x 520 | The app panel with a card loaded |
| `screenshot-2-token-card.png` | 1200 x 630 | A token card as added to a design |
| `screenshot-3-trader-card.png` | 1200 x 630 | A trader card as added to a design |

Cards are drawn by the app's own renderer (`src/card/render.ts`) with sample numbers; the panel is a faithful HTML mock of the App UI Kit panel. Swap in real screenshots from the Canva editor once the app runs against the deployed Worker.

## Reviewer notes (paste into the submission form)

StalkChain is an API-key product. The app uses Canva's OAuth (Auth providers) with StalkChain's own authorization page: the user pastes their StalkChain API key in the authorization tab, it is checked and stored encrypted by our backend, and Canva only receives an opaque access token. Test account: use the reviewer API key provided in the submission (create one at https://data.stalkchain.com/dashboard). Try token `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` and trader `@ansem`.
