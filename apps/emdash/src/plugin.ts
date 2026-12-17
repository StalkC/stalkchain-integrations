import type { PluginContext, SandboxedPlugin } from "emdash/plugin";

import { handleAdmin } from "./admin.js";
import { cardKey, parseCardRef } from "./cards.js";
import { renderCard, renderFallback } from "./render.js";
import { loadCard } from "./service.js";
import { isRecord } from "./stalkchain.js";

/**
 * StalkChain token card: live Solana token and trader cards for EmDash posts.
 *
 * Routes (mounted at /_emdash/api/plugins/stalkchain-token-card/<name>):
 * - `card` (public, GET): `?kind=token&id=<mint>` or `?kind=trader&id=<handle>` returns the card
 *   as escaped HTML plus structured data. Only cards an editor added on the admin page are served,
 *   so visitors cannot make the site owner's key pay for arbitrary lookups.
 * - `admin` (private): Block Kit page and dashboard widget.
 */
const plugin: SandboxedPlugin = {
	routes: {
		card: {
			public: true,
			methods: ["GET"],
			cacheControl: "public, max-age=60, stale-while-revalidate=600",
			handler: async (routeCtx, ctx) => publicCard(routeCtx.input, ctx),
		},
		admin: {
			permission: "content:edit_any",
			handler: async (routeCtx, ctx) => handleAdmin(routeCtx.input, ctx),
		},
	},
};

export default plugin;

async function publicCard(input: unknown, ctx: PluginContext) {
	const query = isRecord(input) ? input : {};
	const ref = parseCardRef(query.kind, query.id);
	if (!ref) return { ok: false, error: "INVALID_INPUT" };
	if (!(await ctx.storage.cards!.exists(cardKey(ref)))) {
		return { ok: false, error: "NOT_REGISTERED", html: renderFallback(ref) };
	}
	const result = await loadCard(ctx, ref);
	if (!result.ok) return { ok: false, error: result.code, html: renderFallback(ref) };
	return {
		ok: true,
		kind: ref.kind,
		id: ref.id,
		stale: result.stale,
		updatedAt: new Date(result.fetchedAt).toISOString(),
		card: result.card,
		html: renderCard(result.card, result.fetchedAt, result.stale),
	};
}
