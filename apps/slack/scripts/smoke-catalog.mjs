// Live check against the FREE catalog endpoint (no key, no credits): every tool this app
// calls must exist with the required params the app sends.
const BASE = process.env.STALKCHAIN_BASE_URL ?? 'https://data.stalkchain.com';
const TOOLS = {
  stalkchain_token_quality: ['token'],
  stalkchain_token_info: ['chain', 'address'],
  stalkchain_fomo_trader_report: ['trader'],
  stalkchain_wallet_portfolio: ['wallet'],
  stalkchain_alert_list: [],
  stalkchain_fomo_alerts: [],
};
let failed = false;
for (const [tool, required] of Object.entries(TOOLS)) {
  const res = await fetch(`${BASE}/api/v1/catalog/search?q=${encodeURIComponent(tool)}`);
  const body = await res.json();
  const hit = body?.data?.results?.find((r) => r.tool === tool);
  const params = (hit?.required_params ?? []).map((p) => p.name).sort();
  const ok = hit && JSON.stringify(params) === JSON.stringify([...required].sort());
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${tool} credits=${hit?.credits ?? '?'} required=[${params}]`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);
