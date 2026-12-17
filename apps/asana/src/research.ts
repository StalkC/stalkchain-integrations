import { clip, formatCount, formatPct, formatUsd } from './format';
import { pickArray, pickAuthorityLive, pickBoolean, pickNumber, pickString } from './pick';
import { CHAIN_LABEL, externalUrl, type Resource, shortAddress } from './resource';
import { StalkChain } from './stalkchain';

export type PillColor = 'green' | 'yellow' | 'orange' | 'red' | 'cool-gray';

export interface Safety {
  label: string;
  color: PillColor;
}

export interface TokenResearch {
  kind: 'token';
  resource: Extract<Resource, { kind: 'token' }>;
  name?: string;
  symbol?: string;
  priceUsd?: number;
  change24hPct?: number;
  marketCapUsd?: number;
  holders?: number;
  trackedHolders?: number;
  trackedValueUsd?: number;
  safety?: Safety;
  fetchedAt: string;
}

export interface TraderResearch {
  kind: 'trader';
  resource: Extract<Resource, { kind: 'trader' }>;
  displayName?: string;
  pnlUsd?: number;
  winRatePct?: number;
  wallets?: number;
  closedPositions?: number;
  fetchedAt: string;
}

export type Research = TokenResearch | TraderResearch;

const PRICE = ['priceUsd', 'usdPrice', 'price.usd', 'price'];
const CHANGE_24H = ['priceChange24hPct', 'priceChange24h', 'change24hPct', 'change24h', 'priceChange.24h', 'priceChange.h24'];
const MCAP = ['marketCapUsd', 'marketCap', 'mcap'];

/** Calls StalkChain with the user's key. Tolerates one tool failing; throws if every call fails. */
export async function fetchResearch(client: StalkChain, r: Resource, now = new Date()): Promise<Research> {
  const fetchedAt = now.toISOString();
  if (r.kind === 'trader') {
    const report = await client.call('stalkchain_fomo_trader_report', { trader: r.handle });
    let winRate = pickNumber(report, ['winRatePct', 'winRate', 'stats.winRate']);
    if (winRate !== undefined && winRate <= 1) winRate *= 100;
    return {
      kind: 'trader',
      resource: r,
      displayName: pickString(report, ['displayName', 'name', 'handle']),
      pnlUsd: pickNumber(report, ['realizedPnlUsd', 'totalPnlUsd', 'pnlUsd', 'pnl.usd', 'pnl']),
      winRatePct: winRate,
      wallets: pickArray(report, ['wallets'])?.length,
      closedPositions: pickNumber(report, ['closedPositions.count', 'closedCount', 'sampleSize', 'closedSample']),
      fetchedAt,
    };
  }

  const tokenCall =
    r.chain === 'solana'
      ? client.call('stalkchain_token_onchain', { token: r.address })
      : client.call('stalkchain_token_info', { chain: r.chain, address: r.address });
  const kolArgs: Record<string, unknown> = { address: r.address, limit: 5 };
  if (r.chain !== 'solana') kolArgs.chain = r.chain;
  const [token, kol] = await Promise.allSettled([tokenCall, client.call('stalkchain_fomo_kol_holders', kolArgs)]);
  if (token.status === 'rejected' && kol.status === 'rejected') throw token.reason;

  const t = token.status === 'fulfilled' ? token.value : undefined;
  const k = kol.status === 'fulfilled' ? kol.value : undefined;
  return {
    kind: 'token',
    resource: r,
    name: pickString(t, ['name']) ?? pickString(k, ['name', 'token.name']),
    symbol: pickString(t, ['symbol', 'ticker']) ?? pickString(k, ['symbol', 'token.symbol']),
    priceUsd: pickNumber(t, PRICE),
    change24hPct: pickNumber(t, CHANGE_24H),
    marketCapUsd: pickNumber(t, MCAP),
    holders: pickNumber(t, ['holders', 'holderCount', 'totalHolders']) ?? pickNumber(k, ['totalHolders', 'holders']),
    trackedHolders: pickNumber(k, ['trackedHolderCount']),
    trackedValueUsd: pickNumber(k, ['trackedValueUsd']),
    safety: r.chain === 'solana' && t !== undefined ? solanaSafety(t) : undefined,
    fetchedAt,
  };
}

export function solanaSafety(onchain: unknown): Safety | undefined {
  if (pickBoolean(onchain, ['rugged', 'isRugged'])) return { label: 'Flagged rugged', color: 'red' };
  const mint = pickAuthorityLive(onchain, ['mintAuthority', 'authorities.mint']);
  const freeze = pickAuthorityLive(onchain, ['freezeAuthority', 'authorities.freeze']);
  if (mint || freeze) {
    const which = mint && freeze ? 'Mint + freeze' : mint ? 'Mint' : 'Freeze';
    return { label: `${which} authority live`, color: 'orange' };
  }
  const risks = pickArray(onchain, ['risks', 'namedRisks']);
  if (risks && risks.length > 0) return { label: `${risks.length} named risk${risks.length > 1 ? 's' : ''}`, color: 'yellow' };
  if (mint === false && freeze === false) return { label: 'Authorities revoked', color: 'green' };
  return undefined;
}

export function title(res: Research): string {
  if (res.kind === 'trader') {
    return res.displayName && res.displayName.toLowerCase() !== res.resource.handle
      ? `${res.displayName} (@${res.resource.handle})`
      : `@${res.resource.handle}`;
  }
  const label = res.symbol ? `$${res.symbol.replace(/^\$/, '')}` : shortAddress(res.resource.address);
  return res.name && res.name !== res.symbol ? `${res.name} (${label})` : label;
}

type WidgetField =
  | { type: 'text_with_icon'; name: string; text: string; icon_url?: string }
  | { type: 'pill'; name: string; text: string; color: PillColor | 'none' };

/** Asana widget: template summary_with_details_v0, 1 to 5 fields. */
export function toWidget(res: Research, iconUrl: string) {
  const fields: WidgetField[] = [];
  const text = (name: string, value: string | undefined) => {
    if (value !== undefined) fields.push({ type: 'text_with_icon', name, text: clip(value) });
  };

  if (res.kind === 'token') {
    const price = formatUsd(res.priceUsd);
    const change = formatPct(res.change24hPct, true);
    text('Price', price && change ? `${price} (${change} 24h)` : price);
    text('Market cap', formatUsd(res.marketCapUsd));
    text('Holders', formatCount(res.holders));
    if (res.trackedHolders !== undefined) {
      const value = formatUsd(res.trackedValueUsd);
      fields.push({
        type: 'pill',
        name: 'Tracked traders holding',
        text: clip(value ? `${res.trackedHolders} · ${value}` : String(res.trackedHolders)),
        color: res.trackedHolders > 0 ? 'green' : 'cool-gray',
      });
    }
    if (res.safety) fields.push({ type: 'pill', name: 'Safety', text: clip(res.safety.label), color: res.safety.color });
  } else {
    if (res.pnlUsd !== undefined) {
      fields.push({
        type: 'pill',
        name: 'Realized PnL',
        text: clip(formatUsd(res.pnlUsd) ?? ''),
        color: res.pnlUsd >= 0 ? 'green' : 'red',
      });
    }
    text('Win rate', formatPct(res.winRatePct));
    text('Wallets', formatCount(res.wallets));
    text('Closed positions sampled', formatCount(res.closedPositions));
  }
  if (fields.length === 0) fields.push({ type: 'text_with_icon', name: 'Status', text: 'No data from StalkChain yet' });

  const subtitle =
    res.kind === 'token' ? `${CHAIN_LABEL[res.resource.chain]} token` : 'Tracked trader';
  return {
    template: 'summary_with_details_v0',
    metadata: {
      title: title(res).slice(0, 200),
      subtitle,
      subicon_url: iconUrl,
      fields: fields.slice(0, 5),
      footer: { footer_type: 'updated', last_updated_at: res.fetchedAt },
    },
  };
}

/** Plain-text task comment written by the "Add StalkChain research" rule action. */
export function toComment(res: Research): string {
  const lines = [`StalkChain research: ${title(res)}`];
  const add = (label: string, v: string | undefined) => {
    if (v !== undefined) lines.push(`${label}: ${v}`);
  };
  if (res.kind === 'token') {
    add('Chain', CHAIN_LABEL[res.resource.chain]);
    add('Address', res.resource.address);
    const change = formatPct(res.change24hPct, true);
    add('Price', formatUsd(res.priceUsd) && (change ? `${formatUsd(res.priceUsd)} (${change} 24h)` : formatUsd(res.priceUsd)));
    add('Market cap', formatUsd(res.marketCapUsd));
    add('Holders', formatCount(res.holders));
    if (res.trackedHolders !== undefined) {
      const v = formatUsd(res.trackedValueUsd);
      add('Tracked traders holding', v ? `${res.trackedHolders} (${v})` : String(res.trackedHolders));
    }
    add('Safety', res.safety?.label);
  } else {
    add('Realized PnL', formatUsd(res.pnlUsd));
    add('Win rate', formatPct(res.winRatePct));
    add('Wallets', formatCount(res.wallets));
    add('Closed positions sampled', formatCount(res.closedPositions));
  }
  lines.push(`Open: ${externalUrl(res.resource)}`);
  lines.push(`Data: StalkChain (data.stalkchain.com), ${res.fetchedAt}. Research only, not financial advice.`);
  return lines.join('\n');
}
