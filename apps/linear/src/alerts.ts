import { code, explorerUrl, plain, shortAddr, str, toIso, usd } from './format';

/** One StalkChain alert, ready to become a Linear issue. */
export interface AlertItem {
  /** Stable key: the same alert never creates two issues in one workspace. */
  dedupeKey: string;
  title: string;
  description: string;
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Accept a tool result (`{data: {alerts: [...]}}`), a bare list, `{alerts}`/`{items}`, or one object. */
export function listOf(body: unknown): Obj[] {
  let b: unknown = body;
  if (isObj(b) && 'data' in b) b = b.data;
  if (isObj(b)) {
    const inner = b.alerts ?? b.items ?? b.events;
    b = Array.isArray(inner) ? inner : [b];
  }
  return Array.isArray(b) ? b.filter(isObj) : [];
}

const KIND_LABEL: Record<string, string> = {
  price_above: 'Price above threshold',
  price_below: 'Price below threshold',
  smart_money_buy: 'Smart money buy',
  insider_moves_supply: 'Insider moved supply',
  insider_buy_back: 'Insider-funded buyer',
  cluster_grows: 'Wallet cluster grew',
  cluster_sells: 'Wallet cluster sold',
  lock_ending: 'Token lock ending',
  liquidity_drop: 'Liquidity drop',
};

function tokenLines(token: string | undefined, chain: string | undefined): string[] {
  if (!token) return [];
  const url = explorerUrl(token, chain);
  return [`- Token: ${code(token)}${chain ? ` (${chain})` : ''}${url ? ` · [explorer](${url})` : ''}`];
}

const FOOTER = '\n\n---\nCreated by StalkChain for Linear from your StalkChain account. Research data, not financial advice.';

/** A user's own alert (stalkchain_alert_list) that has fired. */
export function fromUserAlert(a: Obj): AlertItem | null {
  const id = str(a.id);
  const firedAt = str(a.firedAt);
  if (!id || !firedAt) return null;
  const kind = str(a.kind) ?? 'alert';
  const token = str(a.token);
  const chain = str(a.chain);
  const symbol = str(a.symbol);
  const name = symbol ? `$${plain(symbol, 20)}` : token ? shortAddr(token) : 'token';
  const lines = [
    `**${KIND_LABEL[kind] ?? kind}** on ${name}`,
    '',
    ...(str(a.firedDetail) ? [plain(str(a.firedDetail)!, 1000), ''] : []),
    ...tokenLines(token, chain),
    `- Alert kind: ${code(kind)}`,
    ...(usd(a.priceUsd) ? [`- Threshold: ${usd(a.priceUsd)}`] : []),
    ...(str(a.minTraders) ? [`- Min traders: ${str(a.minTraders)}`] : []),
    `- Fired: ${firedAt}`,
    ...(str(a.note) ? [`- Note: ${plain(str(a.note)!, 200)}`] : []),
    `- Alert id: ${code(id)}`,
  ];
  return {
    dedupeKey: `alert:${id}:${firedAt}`,
    title: `StalkChain: ${KIND_LABEL[kind] ?? kind} on ${name}`.slice(0, 250),
    description: lines.join('\n') + FOOTER,
  };
}

/** One item of the live feed (stalkchain_fomo_alerts) or a forwarded payload of the same shape. */
export function fromFeedItem(a: Obj): AlertItem | null {
  const eventId = str(a.eventId) ?? str(a.id);
  if (!eventId) return null;
  const type = str(a.alertType) ?? str(a.type) ?? 'activity';
  const trader = str(a.trader);
  const tokenAddr = str(a.tokenAddress);
  const tokenName = str(a.token);
  const chain = str(a.chain);
  const value = usd(a.tradeUsd) ?? usd(a.usdValue);
  const who = trader ? `@${plain(trader, 40)}` : 'A tracked trader';
  const what = tokenName ? `$${plain(tokenName, 20)}` : tokenAddr ? shortAddr(tokenAddr) : '';
  const lines = [
    `**${who}: ${type}${what ? ` ${what}` : ''}**${value ? ` (${value})` : ''}`,
    '',
    ...(str(a.text) ? [plain(str(a.text)!, 1000), ''] : []),
    ...tokenLines(tokenAddr, chain),
    ...(trader ? [`- Trader: ${code(trader)} (add \`trader:${trader.replace(/^@/, '')}\` to an issue for a full report)`] : []),
    ...(toIso(a.ts) ? [`- Time: ${toIso(a.ts)}`] : []),
    `- Event id: ${code(eventId)}`,
  ];
  return {
    dedupeKey: `feed:${eventId}`,
    title: `StalkChain: ${who} ${type}${what ? ` ${what}` : ''}${value ? ` (${value})` : ''}`.slice(0, 250),
    description: lines.join('\n') + FOOTER,
  };
}

export function itemsFromAlertList(body: unknown, since?: string): AlertItem[] {
  const sinceMs = since ? Date.parse(since) : 0;
  return listOf(body)
    .filter((a) => {
      const fired = str(a.firedAt);
      return fired !== undefined && Date.parse(fired) >= sinceMs;
    })
    .map(fromUserAlert)
    .filter((x): x is AlertItem => x !== null);
}

export function itemsFromFeed(body: unknown): AlertItem[] {
  return listOf(body)
    .map(fromFeedItem)
    .filter((x): x is AlertItem => x !== null);
}

/** Forwarded payloads may be either shape; a `kind` + `firedAt` means a user alert. */
export function itemsFromWebhook(body: unknown): AlertItem[] {
  return listOf(body)
    .map((a) => (str(a.kind) && str(a.firedAt) ? fromUserAlert(a) : fromFeedItem(a)))
    .filter((x): x is AlertItem => x !== null);
}

/** Newest `ts` in a feed body, to poll only newer items next time. */
export function newestTs(body: unknown): string | undefined {
  let best: number | undefined;
  for (const a of listOf(body)) {
    const iso = toIso(a.ts);
    const t = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(t) && (best === undefined || t > best)) best = t;
  }
  return best === undefined ? undefined : new Date(best).toISOString();
}
