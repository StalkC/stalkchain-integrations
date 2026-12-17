/**
 * StalkChain cards for any EmDash theme (no build step).
 *
 * Add to your site layout, after the post content:
 *   <script type="module" src="/stalkchain-cards.js"></script>
 *
 * It replaces shortcodes such as [stalkchain token="<mint>"] or [stalkchain trader="<handle>"]
 * inside <article> elements (or any element with data-stalkchain-scan) with the live card, and
 * fills explicit placeholders: <div data-stalkchain-card="token:<mint>"></div>.
 * Cards come from the plugin's public route on your own site, so no key ever reaches the browser.
 */

export const ROUTE = "/_emdash/api/plugins/stalkchain-token-card/card";
// Editors' rich text often turns straight quotes into curly ones; accept both.
export const SHORTCODE = /\[stalkchain\s+(token|trader)\s*=\s*["'“”‘’]?([A-Za-z0-9_.@-]{1,64})["'“”‘’]?\s*\]/g;

/** Find every shortcode in a string. */
export function findShortcodes(text) {
	return [...text.matchAll(SHORTCODE)].map((m) => ({ match: m[0], index: m.index, kind: m[1], id: m[2].replace(/^@/, "") }));
}

async function fill(el, kind, id) {
	try {
		const res = await fetch(`${ROUTE}?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`, {
			headers: { Accept: "application/json" },
		});
		const body = await res.json();
		const html = body && body.data && typeof body.data.html === "string" ? body.data.html : "";
		// The plugin escapes every value it puts in this markup.
		if (html) el.innerHTML = html;
		else el.remove();
	} catch {
		el.remove();
	}
}

function scan(root) {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const nodes = [];
	while (walker.nextNode()) if (walker.currentNode.nodeValue.includes("[stalkchain")) nodes.push(walker.currentNode);
	for (const node of nodes) {
		const text = node.nodeValue;
		const found = findShortcodes(text);
		if (!found.length) continue;
		const frag = document.createDocumentFragment();
		let last = 0;
		for (const s of found) {
			frag.append(text.slice(last, s.index));
			const holder = document.createElement("div");
			holder.className = "stalkchain-card-slot";
			frag.append(holder);
			fill(holder, s.kind, s.id);
			last = s.index + s.match.length;
		}
		frag.append(text.slice(last));
		node.replaceWith(frag);
	}
}

if (typeof document !== "undefined") {
	const run = () => {
		document.querySelectorAll("article, [data-stalkchain-scan]").forEach(scan);
		document.querySelectorAll("[data-stalkchain-card]:empty").forEach((el) => {
			const [kind, ...rest] = el.getAttribute("data-stalkchain-card").split(":");
			fill(el, kind, rest.join(":"));
		});
	};
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
	else run();
}
