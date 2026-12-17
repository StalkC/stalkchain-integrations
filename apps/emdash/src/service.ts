/**
 * Card loading with caching and graceful fallback, shared by the public route and the admin page.
 *
 * - Fresh cache (younger than the "cacheMinutes" setting) is served without calling StalkChain.
 * - When the cache is stale, one request refreshes it; concurrent visitors get the stale copy
 *   while a short KV lock is held, so a busy post cannot fan out into many paid calls.
 * - When StalkChain fails or no key is set, the last good card is served marked stale; with no
 *   cached card the caller gets an error code and renders the fallback card.
 */

import type { PluginContext } from "emdash/plugin";

import { cardKey, fetchCard, type Card, type CardRef } from "./cards.js";
import { StalkChainApiError } from "./stalkchain.js";

export interface CachedCard {
	card: Card;
	fetchedAt: number;
}

export type LoadResult =
	| { ok: true; card: Card; fetchedAt: number; stale: boolean }
	| { ok: false; code: string; message: string };

export interface RegisteredCard {
	kind: Card["kind"];
	id: string;
	label: string;
	addedAt: string;
}

export const DEFAULT_CACHE_MINUTES = 10;
const LOCK_MS = 20_000;

export async function cacheMinutes(ctx: PluginContext): Promise<number> {
	const value = await ctx.settings.get<number>("cacheMinutes");
	if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_CACHE_MINUTES;
	return Math.min(1440, Math.max(1, Math.round(value)));
}

export async function apiKey(ctx: PluginContext): Promise<string | null> {
	const value = await ctx.settings.get<string>("apiKey");
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function loadCard(
	ctx: PluginContext,
	ref: CardRef,
	options: { force?: boolean; now?: number } = {},
): Promise<LoadResult> {
	const now = options.now ?? Date.now();
	const key = cardKey(ref);
	const cached = await ctx.kv.get<CachedCard>(`cache:${key}`);
	const ttlMs = (await cacheMinutes(ctx)) * 60_000;
	if (!options.force && cached && now - cached.fetchedAt < ttlMs) {
		return { ok: true, card: cached.card, fetchedAt: cached.fetchedAt, stale: false };
	}

	const keyValue = await apiKey(ctx);
	if (!keyValue) {
		if (cached) return { ok: true, card: cached.card, fetchedAt: cached.fetchedAt, stale: true };
		return {
			ok: false,
			code: "NOT_CONFIGURED",
			message: "Add your StalkChain API key in the plugin settings.",
		};
	}
	if (!ctx.http) {
		return { ok: false, code: "NO_NETWORK", message: "The network capability was not granted." };
	}

	// Single refresher: whoever wins the lock calls StalkChain; others serve what is cached.
	const locked = Boolean(cached && !options.force);
	if (cached && locked && !(await takeLock(ctx, key, now))) {
		return { ok: true, card: cached.card, fetchedAt: cached.fetchedAt, stale: true };
	}

	try {
		const card = await fetchCard((url, init) => ctx.http!.fetch(url, init), keyValue, ref);
		await ctx.kv.set(`cache:${key}`, { card, fetchedAt: now } satisfies CachedCard);
		return { ok: true, card, fetchedAt: now, stale: false };
	} catch (error) {
		const code = error instanceof StalkChainApiError ? error.code : "UPSTREAM_ERROR";
		const status = error instanceof StalkChainApiError ? error.status : null;
		ctx.log.warn("StalkChain card refresh failed", { card: key, code, status });
		if (cached) return { ok: true, card: cached.card, fetchedAt: cached.fetchedAt, stale: true };
		return { ok: false, code, message: friendlyError(error) };
	} finally {
		if (locked) await ctx.kv.delete(`lock:${key}`);
	}
}

async function takeLock(ctx: PluginContext, key: string, now: number): Promise<boolean> {
	const lockKey = `lock:${key}`;
	const current = await ctx.kv.getVersioned<number>(lockKey);
	if (current && now - current.value < LOCK_MS) return false;
	const result = await ctx.kv.compareAndSet(lockKey, current?.revision ?? null, now);
	return result.applied;
}

function friendlyError(error: unknown): string {
	if (error instanceof StalkChainApiError) {
		if (error.status === 401 || error.status === 403) return "StalkChain rejected the API key. Check it in the plugin settings.";
		if (error.status === 402) return "Your StalkChain plan is out of calls. Top up at data.stalkchain.com/dashboard.";
		if (error.status === 404 || error.status === 400) return "StalkChain has no data for this token or trader.";
		if (error.status === 429) return "StalkChain rate limit reached. Try again in a minute.";
		return "StalkChain is unavailable right now. Try again shortly.";
	}
	return "Could not reach StalkChain.";
}
