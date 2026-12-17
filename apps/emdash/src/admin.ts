/**
 * Block Kit admin: the "Token cards" page (add, preview, refresh, remove, copy shortcode) and the
 * dashboard widget. Sandboxed plugins cannot ship React, so everything here is declarative JSON.
 */

import type { PluginContext } from "emdash/plugin";

import { cardKey, parseCardRef, shortcode, type Card, type CardRef } from "./cards.js";
import { formatCount, formatPct, formatUsd } from "./render.js";
import { apiKey, cacheMinutes, loadCard, type RegisteredCard } from "./service.js";
import { isRecord } from "./stalkchain.js";

type Block = Record<string, unknown>;
interface BlockResponse {
	blocks: Block[];
	toast?: { message: string; type: "success" | "error" | "info" };
}

export const PAGE = "/cards";
const MAX_CARDS = 200;

export async function handleAdmin(input: unknown, ctx: PluginContext): Promise<BlockResponse> {
	if (!isRecord(input) || typeof input.type !== "string") return page(ctx);

	if (input.type === "page_load") {
		return typeof input.page === "string" && input.page.startsWith("widget:") ? widget(ctx) : page(ctx);
	}

	if (input.type === "form_submit" && input.action_id === "add_card") {
		const values = isRecord(input.values) ? input.values : {};
		const ref = parseCardRef(values.kind, values.id);
		if (!ref) {
			return page(ctx, {
				toast: { type: "error", message: "Enter a Solana mint address (token) or a trader handle." },
			});
		}
		return addCard(ctx, ref);
	}

	if (input.type === "block_action" && input.action_id === "card_menu" && typeof input.value === "string") {
		const [verb, kind, ...rest] = input.value.split(":");
		const ref = parseCardRef(kind, rest.join(":"));
		if (!ref) return page(ctx);
		if (verb === "remove") {
			await ctx.storage.cards!.delete(cardKey(ref));
			await ctx.kv.delete(`cache:${cardKey(ref)}`);
			return page(ctx, { toast: { type: "success", message: `Removed ${shortcode(ref)}` } });
		}
		if (verb === "refresh" || verb === "preview") {
			const result = await loadCard(ctx, ref, { force: verb === "refresh" });
			if (!result.ok) return page(ctx, { toast: { type: "error", message: result.message } });
			return page(ctx, { preview: { ref, card: result.card, stale: result.stale } });
		}
	}

	return page(ctx);
}

async function addCard(ctx: PluginContext, ref: CardRef): Promise<BlockResponse> {
	const cards = ctx.storage.cards!;
	const key = cardKey(ref);
	if (!(await cards.exists(key)) && (await cards.count()) >= MAX_CARDS) {
		return page(ctx, { toast: { type: "error", message: `Limit of ${MAX_CARDS} cards reached. Remove one first.` } });
	}
	// Fetch before registering, so a typo never becomes a public card that only ever shows the fallback.
	const result = await loadCard(ctx, ref, { force: true });
	if (!result.ok) return page(ctx, { toast: { type: "error", message: result.message } });
	const record: RegisteredCard = {
		kind: ref.kind,
		id: ref.id,
		label: cardLabel(result.card),
		addedAt: new Date().toISOString(),
	};
	await cards.put(key, record);
	return page(ctx, {
		preview: { ref, card: result.card, stale: false },
		toast: { type: "success", message: `Card ready. Paste ${shortcode(ref)} into a post.` },
	});
}

async function page(
	ctx: PluginContext,
	extra: { preview?: { ref: CardRef; card: Card; stale: boolean }; toast?: BlockResponse["toast"] } = {},
): Promise<BlockResponse> {
	const blocks: Block[] = [{ type: "header", text: "StalkChain token cards" }];
	if (!(await apiKey(ctx))) {
		blocks.push({
			type: "banner",
			variant: "alert",
			title: "Add your StalkChain API key",
			description:
				"Cards are fetched with your own key (sc_...) from data.stalkchain.com/dashboard. Each refresh uses calls from your StalkChain plan.",
		});
		blocks.push({
			type: "actions",
			elements: [
				{ type: "link", label: "Open plugin settings", target: { kind: "plugin-settings" }, appearance: "primary" },
				{
					type: "link",
					label: "Get an API key",
					target: { kind: "external", url: "https://data.stalkchain.com/dashboard" },
				},
			],
		});
	}

	blocks.push({
		type: "form",
		block_id: "add",
		fields: [
			{
				type: "select",
				action_id: "kind",
				label: "Card type",
				options: [
					{ label: "Solana token", value: "token" },
					{ label: "Tracked trader", value: "trader" },
				],
				initial_value: "token",
			},
			{
				type: "text_input",
				action_id: "id",
				label: "Token mint address or trader handle",
				placeholder: "So11111111111111111111111111111111111111112",
			},
		],
		submit: { label: "Preview and add card", action_id: "add_card" },
	});

	if (extra.preview) blocks.push(...previewBlocks(extra.preview.ref, extra.preview.card, extra.preview.stale));

	const { items } = await ctx.storage.cards!.query({ orderBy: { addedAt: "desc" }, limit: 100 });
	blocks.push({ type: "divider" });
	blocks.push({
		type: "table",
		columns: [
			{ key: "label", label: "Card" },
			{ key: "shortcode", label: "Shortcode", format: "code" },
			{ key: "addedAt", label: "Added", format: "relative_time" },
			{ key: "actions", label: "", format: "element" },
		],
		rows: items.map(({ data }) => {
			const card = data as RegisteredCard;
			const ref: CardRef = { kind: card.kind, id: card.id };
			const value = `${card.kind}:${card.id}`;
			return {
				label: card.label,
				shortcode: shortcode(ref),
				addedAt: card.addedAt,
				actions: {
					type: "menu",
					action_id: "card_menu",
					label: "Actions",
					items: [
						{ label: "Preview", value: `preview:${value}` },
						{ label: "Refresh now", value: `refresh:${value}` },
						{ label: "Remove", value: `remove:${value}` },
					],
				},
			};
		}),
		page_action_id: "cards_page",
		empty_text: "No cards yet. Add a token or trader above.",
	});
	blocks.push({
		type: "context",
		text: `Only cards listed here are served on your site. Data is cached for ${await cacheMinutes(ctx)} minutes (change it in settings).`,
	});
	return extra.toast ? { blocks, toast: extra.toast } : { blocks };
}

function previewBlocks(ref: CardRef, card: Card, stale: boolean): Block[] {
	const blocks: Block[] = [{ type: "divider" }, { type: "header", text: `Preview: ${cardLabel(card)}` }];
	if (card.kind === "token") {
		blocks.push({
			type: "stats",
			items: [
				{ label: "Price", value: formatUsd(card.priceUsd) },
				{
					label: "24h",
					value: formatPct(card.change24hPct, true),
					trend: card.change24hPct === null ? "neutral" : card.change24hPct >= 0 ? "up" : "down",
				},
				{ label: "Holders", value: formatCount(card.holders) },
				{
					label: "Tracked traders holding",
					value: formatCount(card.trackedHolders),
					description: card.trackedValueUsd === null ? undefined : formatUsd(card.trackedValueUsd),
				},
			],
		});
		blocks.push({
			type: "banner",
			variant: card.safety.level === "bad" ? "error" : card.safety.level === "good" ? "default" : "alert",
			title: `Safety: ${card.safety.label}${card.safety.riskScore !== null ? ` (risk ${card.safety.riskScore}/10)` : ""}`,
			description: card.safety.flags.join(" · ") || "No on-chain flags returned.",
		});
	} else {
		blocks.push({
			type: "stats",
			items: [
				{
					label: "PnL (all time)",
					value: formatUsd(card.pnlUsd),
					trend: card.pnlUsd === null ? "neutral" : card.pnlUsd >= 0 ? "up" : "down",
				},
				{ label: "Win rate", value: formatPct(card.winRatePct) },
				{ label: "Portfolio", value: formatUsd(card.portfolioValueUsd) },
				{ label: "Followers", value: formatCount(card.followers) },
			],
		});
	}
	blocks.push({ type: "context", text: `Paste this shortcode into any post${stale ? " (showing cached data)" : ""}:` });
	blocks.push({ type: "code", code: shortcode(ref), language: "bash" });
	return blocks;
}

async function widget(ctx: PluginContext): Promise<BlockResponse> {
	const configured = Boolean(await apiKey(ctx));
	const count = await ctx.storage.cards!.count();
	return {
		blocks: [
			{
				type: "stats",
				items: [
					{ label: "Cards on site", value: String(count) },
					{ label: "API key", value: configured ? "Connected" : "Missing", trend: configured ? "up" : "down" },
				],
			},
			{
				type: "actions",
				elements: [{ type: "link", label: "Manage cards", target: { kind: "plugin-page", path: PAGE } }],
			},
		],
	};
}

export function cardLabel(card: Card): string {
	if (card.kind === "token") return card.symbol ? `$${card.symbol}` : `${card.id.slice(0, 4)}…${card.id.slice(-4)}`;
	return `@${card.handle}`;
}
