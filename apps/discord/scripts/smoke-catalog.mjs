// Live check against the FREE catalog endpoint (no key, no credits): every tool this app
// calls must exist with the required params the app sends.
const BASE = process.env.STALKCHAIN_BASE_URL ?? 'https://data.stalkchain.com';
const TOOLS = {
  stalkchain_token_quality: ['token'],
  stalkchain_token_info: ['chain', 'address'],
  stalkchain_wallet_portfolio: ['wallet'],
  stalkchain_fomo_trader_report: ['trader'],
  stalkchain_fomo_leaderboard: ['window'],
  stalkchain_fomo_multi_trader_entries: [],
};
const results = await Promise.all(
  Object.entries(TOOLS).map(async ([tool, required]) => {
    const res = await fetch(`${BASE}/api/v1/catalog/search?q=${encodeURIComponent(tool)}`);
    const hit = (await res.json())?.data?.results?.find((r) => r.tool === tool);
    const params = (hit?.required_params ?? []).map((p) => p.name).sort();
    const ok = Boolean(hit) && JSON.stringify(params) === JSON.stringify([...required].sort());
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${tool} credits=${hit?.credits ?? '?'} required=[${params}]`);
    return ok;
  }),
);
process.exit(results.every(Boolean) ? 0 : 1);
