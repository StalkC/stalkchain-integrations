// Every message the bot sends, as Discord embeds and link buttons.
// Field names follow the tool results documented in openapi/openapi.json.
import { md, num, pct, short, signedUsd, usd, yesNo } from './format';

const SITE = 'https://stalkchain.com';
const DASHBOARD = 'https://data.stalkchain.com/dashboard';
const BRAND = 0x2d5be3;
const RED = 0xda373c;

export interface Embed {
  title?: string;
  description?: string;
  color: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
}
interface LinkButton {
  type: 2;
  style: 5;
  label: string;
  url: string;
}
export interface Message {
  embeds: Embed[];
  components?: { type: 1; components: LinkButton[] }[];
  /** Nothing the bot says may ping anyone. */
  allowed_mentions: { parse: [] };
}

type Credits = { charged?: number } | undefined;

function message(embed: Omit<Embed, 'color'> & { color?: number }, links: [string, string][] = []): Message {
  return {
    embeds: [{ color: BRAND, ...embed }],
    ...(links.length
      ? { components: [{ type: 1 as const, components: links.map(([label, url]) => ({ type: 2 as const, style: 5 as const, label, url })) }] }
      : {}),
    allowed_mentions: { parse: [] },
  };
}

function footer(credits: Credits, ...extra: (string | undefined)[]) {
  const cost = typeof credits?.charged === 'number' ? `${num(credits.charged)} credits` : undefined;
  return { text: ['StalkChain', ...extra, cost, 'Not financial advice'].filter(Boolean).join(' · ') };
}

const grid = (pairs: [string, string][]) => pairs.map(([name, value]) => ({ name, value, inline: true }));
/** Discord renders <t:…:R> as "5 minutes ago" in each reader's language. */
const ago = (iso: string) => `<t:${Math.floor(Date.parse(iso) / 1000)}:R>`;

// ---------- token ----------

export interface TokenQuality {
  found?: boolean;
  symbol?: string | null;
  verified?: boolean;
  organicScore?: number | null;
  organicScoreLabel?: string | null;
  holders?: number | null;
  marketCapUsd?: number | null;
  liquidityUsd?: number | null;
  audit?: {
    mintAuthorityDisabled?: boolean | null;
    freezeAuthorityDisabled?: boolean | null;
    topHoldersPercent?: number | null;
    devBalancePercent?: number | null;
  };
  organicVolumeShare?: Record<string, number | null>;
  partial?: boolean;
}

export function solanaTokenMessage(mint: string, q: TokenQuality, credits?: Credits): Message {
  if (q.found === false) {
    return message({ description: `StalkChain has no quality data for \`${mint}\` yet.`, footer: footer(credits) });
  }
  const score =
    typeof q.organicScore === 'number' ? `${q.organicScore.toFixed(0)}/100${q.organicScoreLabel ? ` (${md(q.organicScoreLabel)})` : ''}` : 'n/a';
  const audit = q.audit ?? {};
  return message(
    {
      title: `${q.symbol ? `$${md(q.symbol, 40)}` : short(mint)} · Solana token`,
      description: `\`${mint}\``,
      fields: grid([
        ['Organic score', score],
        ['Verified', yesNo(q.verified)],
        ['Holders', num(q.holders)],
        ['Market cap', usd(q.marketCapUsd)],
        ['Liquidity', usd(q.liquidityUsd)],
        ['Organic volume 24h', pct(q.organicVolumeShare?.['24h'])],
        ['Mint authority', yesNo(audit.mintAuthorityDisabled, 'Revoked', '⚠️ Live')],
        ['Freeze authority', yesNo(audit.freezeAuthorityDisabled, 'Revoked', '⚠️ Live')],
        ['Top holders', pct(audit.topHoldersPercent)],
        ['Developer holds', pct(audit.devBalancePercent)],
      ]),
      footer: footer(credits, q.partial ? 'partial data' : undefined),
    },
    [
      ['Open on StalkChain', `${SITE}/token/${mint}`],
      ['Solscan', `https://solscan.io/token/${mint}`],
      ['DexScreener', `https://dexscreener.com/solana/${mint}`],
    ],
  );
}

export interface TokenInfo {
  chainLabel?: string | null;
  name?: string | null;
  symbol?: string | null;
  priceUsd?: number | null;
  marketCapUsd?: number | null;
  fdvUsd?: number | null;
  liquidityUsd?: number | null;
}

export function evmTokenMessage(address: string, chain: string, t: TokenInfo, credits?: Credits): Message {
  const title = t.symbol ? `$${md(t.symbol, 40)}${t.name ? ` (${md(t.name, 60)})` : ''}` : short(address);
  return message(
    {
      title: `${title} · ${md(t.chainLabel ?? chain)}`,
      description: `\`${address}\``,
      fields: grid([
        ['Price', usd(t.priceUsd)],
        ['Market cap', usd(t.marketCapUsd)],
        ['FDV', usd(t.fdvUsd)],
        ['Liquidity', usd(t.liquidityUsd)],
      ]),
      footer: footer(credits),
    },
    [
      ['Open on StalkChain', `${SITE}/token/${address}?chain=${chain}`],
      ['DexScreener', `https://dexscreener.com/${chain === 'hyperliquid' ? 'hyperevm' : chain}/${address}`],
    ],
  );
}

// ---------- wallet ----------

interface Holding {
  symbol?: string;
  valueUsd?: number;
  portfolioPct?: number;
  chain?: string;
  chainLabel?: string;
}

/** Discord rejects the whole message when one field is over 1,024 characters. */
const FIELD_LIMIT = 1024;

function holdingLines(holdings: Holding[], max: number, withChain: boolean): string {
  let text = '';
  for (const h of holdings.slice(0, max)) {
    const share = typeof h.portfolioPct === 'number' ? ` (${pct(h.portfolioPct, 0)})` : '';
    const chain = withChain ? ` · ${md(h.chainLabel ?? h.chain, 20)}` : '';
    const line = `**${md(h.symbol ?? '?', 30)}** ${usd(h.valueUsd)}${share}${chain}`;
    if (text.length + line.length + 1 > FIELD_LIMIT) break;
    text += text ? `\n${line}` : line;
  }
  return text;
}

export interface WalletPortfolio {
  totalValueUsd?: number;
  holdingCount?: number;
  byChain?: { chain: string; chainLabel?: string; valueUsd?: number }[];
  holdings?: Holding[];
  failedChains?: { chain: string }[];
}

export function walletMessage(address: string, p: WalletPortfolio, credits?: Credits): Message {
  const byValue = (a: { valueUsd?: number }, b: { valueUsd?: number }) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0);
  const chains = (p.byChain ?? [])
    .filter((c) => (c.valueUsd ?? 0) > 0)
    .sort(byValue)
    .slice(0, 5)
    .map((c) => `${md(c.chainLabel ?? c.chain, 20)} ${usd(c.valueUsd)}`);
  const holdings = holdingLines([...(p.holdings ?? [])].sort(byValue), 8, true);
  const failed = (p.failedChains ?? []).map((c) => c.chain);
  return message(
    {
      title: `Wallet ${short(address)}`,
      description: `\`${address}\``,
      fields: [
        ...grid([
          ['Total value', usd(p.totalValueUsd)],
          ['Tokens', num(p.holdingCount ?? p.holdings?.length)],
          ['By chain', chains.join('\n') || 'n/a'],
        ]),
        ...(holdings ? [{ name: 'Top holdings', value: holdings }] : []),
      ],
      footer: footer(credits, failed.length ? `could not read ${failed.join(', ')}` : undefined),
    },
    [['Open on StalkChain', `${SITE}/wallet/${address}`]],
  );
}

// ---------- traders ----------

export interface TraderReport {
  identity?: {
    handle?: string;
    displayName?: string | null;
    wallets?: { solana?: string[] | string | null; evm?: string[] | string | null };
    pnlUsd?: number | null;
    volumeUsd?: number | null;
    trades?: number | null;
    followers?: number | null;
  } | null;
  portfolio?: { totalValueUsd?: number | null; topHoldings?: Holding[] } | null;
  closedPositions?: {
    closedSampled?: number;
    wins?: number;
    losses?: number;
    winRatePct?: number | null;
    best?: { token?: string; realizedPnlUsd?: number } | null;
    worst?: { token?: string; realizedPnlUsd?: number } | null;
  } | null;
}

export function traderMessage(handle: string, r: TraderReport, credits?: Credits): Message {
  const id = r.identity;
  if (!id) {
    return message({
      description: `StalkChain does not track a trader called \`${handle}\`. Find handles with \`/stalkchain traders\`.`,
      footer: footer(credits),
    });
  }
  const closed = r.closedPositions;
  const close = (c?: { token?: string; realizedPnlUsd?: number } | null) => (c ? `${md(c.token ?? '?', 30)} ${signedUsd(c.realizedPnlUsd)}` : 'n/a');
  const holdings = holdingLines(r.portfolio?.topHoldings ?? [], 5, false);
  const wallets = [id.wallets?.solana, id.wallets?.evm].flatMap((w) => w ?? []).filter(Boolean);
  return message(
    {
      title: `@${md(id.handle ?? handle, 64)}${id.displayName ? ` · ${md(id.displayName, 60)}` : ''}`,
      fields: [
        ...grid([
          ['PnL', signedUsd(id.pnlUsd)],
          ['Win rate', typeof closed?.winRatePct === 'number' ? `${pct(closed.winRatePct, 0)} (${num(closed.wins)}W / ${num(closed.losses)}L)` : 'n/a'],
          ['Volume', usd(id.volumeUsd)],
          ['Trades', num(id.trades)],
          ['Portfolio', usd(r.portfolio?.totalValueUsd)],
          ['Followers', num(id.followers)],
          ['Best close', close(closed?.best)],
          ['Worst close', close(closed?.worst)],
        ]),
        ...(holdings ? [{ name: 'Top holdings', value: holdings }] : []),
      ],
      footer: footer(credits, closed?.closedSampled ? `win rate over ${num(closed.closedSampled)} closed positions` : undefined),
    },
    wallets.slice(0, 3).map((w): [string, string] => [`Wallet ${short(w)}`, `${SITE}/wallet/${encodeURIComponent(w)}`]),
  );
}

export interface Leaderboard {
  /** True when StalkChain served an older snapshot instead of a live board. */
  stale?: boolean;
  capturedAt?: string | null;
  traders?: { rank?: number; handle?: string; pnlUsd?: number | null; trades?: number | null; followers?: number | null }[];
}

const WINDOW_LABEL: Record<string, string> = { '24h': 'last 24 hours', '7d': 'last 7 days', '30d': 'last 30 days', all: 'all time' };

export function leaderboardMessage(window: string, board: Leaderboard, credits?: Credits): Message {
  const lines = (board.traders ?? [])
    .slice(0, 10)
    .map((t, i) => `**${t.rank ?? i + 1}.** @${md(t.handle ?? '?', 40)} **${signedUsd(t.pnlUsd)}** · ${num(t.trades)} trades · ${num(t.followers)} followers`);
  const age = board.stale && board.capturedAt ? `⚠️ Not live: this ranking was captured ${ago(board.capturedAt)}.\n\n` : '';
  return message({
    title: `Top traders by PnL · ${WINDOW_LABEL[window] ?? window}`,
    description: lines.length ? `${age}${lines.join('\n')}\n\nLook one up with \`/stalkchain trader\`.` : 'StalkChain returned no traders for this window.',
    footer: footer(credits),
  });
}

export interface SmartMoney {
  minTraders?: number;
  coveredFrom?: string | null;
  alertsScanned?: number;
  matches?: {
    token?: string | null;
    tokenAddress?: string;
    chain?: string | null;
    distinctTraders?: number;
    lastEntryAt?: string | null;
    traders?: { handle?: string }[];
  }[];
}

export function smartMoneyMessage(windowMinutes: number, r: SmartMoney, credits?: Credits): Message {
  const window = windowMinutes < 60 ? `${windowMinutes} minutes` : windowMinutes === 60 ? 'hour' : `${windowMinutes / 60} hours`;
  const title = `Smart money buys · last ${window}`;
  const matches = (r.matches ?? []).slice(0, 10);
  if (!matches.length) {
    // No trades scanned means the feed is quiet or down, which is not the same as "nobody is buying".
    const description = r.alertsScanned
      ? `No token was bought by ${r.minTraders ?? 3} or more tracked traders. Try a longer window.`
      : 'StalkChain’s live trade feed has no trades for this window, so there is nothing to compare. Try again later.';
    return message({ title, description, footer: footer(credits) });
  }
  const lines = matches.map((m) => {
    const names = (m.traders ?? []).slice(0, 3).map((t) => `@${md(t.handle ?? '?', 30)}`);
    const more = (m.distinctTraders ?? 0) - names.length;
    const who = names.length ? `\n${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}` : '';
    return (
      `**$${md(m.token ?? '?', 30)}** · ${num(m.distinctTraders)} traders${m.chain ? ` · ${md(m.chain)}` : ''}` +
      `${m.lastEntryAt ? ` · ${ago(m.lastEntryAt)}` : ''}${who}${m.tokenAddress ? `\n\`${m.tokenAddress}\`` : ''}`
    );
  });
  const covered = r.coveredFrom ? `Trades since ${ago(r.coveredFrom)}.\n\n` : '';
  return message({ title, description: `${covered}${lines.join('\n\n')}`, footer: footer(credits) });
}

// ---------- help, keys, errors ----------

export function errorMessage(text: string): Message {
  return message({ description: text, color: RED });
}

export function noticeMessage(text: string, links: [string, string][] = []): Message {
  return message({ description: text }, links);
}

export function helpMessage(setupUrl: string): Message {
  return message(
    {
      title: 'StalkChain commands',
      description: [
        '**Look something up**',
        '`/stalkchain token` quality card for a Solana mint, or price and market cap for a 0x token',
        '`/stalkchain wallet` what any Solana or EVM wallet holds',
        '`/stalkchain trader` one tracked trader’s record',
        '`/stalkchain traders` the most profitable tracked traders',
        '`/stalkchain smart-money` tokens several tracked traders just bought',
        '',
        '**Set up**',
        '`/stalkchain connect` connect a StalkChain API key, for you or for the server',
        '`/stalkchain status` which keys are connected',
        '`/stalkchain disconnect` delete a connected key',
        '',
        'Add `private:True` to a lookup to see the answer alone. Lookups use the connected key’s StalkChain credits. This app is read-only: it never trades.',
      ].join('\n'),
    },
    [
      ['Setup guide', setupUrl],
      ['Get an API key', DASHBOARD],
      ['Privacy', 'https://data.stalkchain.com/privacy'],
      ['Support', `${setupUrl}#support`],
    ],
  );
}

export function notConnectedMessage(inServer: boolean): Message {
  return message(
    {
      color: RED,
      title: 'Connect a StalkChain API key first',
      description:
        'No key is connected yet, so this lookup did not run.\n\n' +
        '**For you:** `/stalkchain connect for:me`\n' +
        (inServer ? '**For everyone here:** someone with Manage Server runs `/stalkchain connect for:server`\n' : '') +
        '\nJust connected one? Give it a minute, then try again.',
    },
    [['Get an API key', DASHBOARD]],
  );
}
