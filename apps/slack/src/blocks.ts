// Block Kit for every surface: lookup cards, alert posts, App Home and the settings modal.
// Field names follow the tool results documented in openapi/openapi.json.
import type { AnyMessageBlock, HomeTabView, ModalView } from 'slack-cloudflare-workers';
import { esc, num, pct, short, signedUsd, usd, yesNo } from './format';
import type { EvmChain } from './parse';

const SITE = 'https://stalkchain.com';
const DASHBOARD = 'https://data.stalkchain.com/dashboard';

type Blocks = AnyMessageBlock[];
type Credits = { charged?: number; remaining?: number } | undefined;

function fields(pairs: [string, string][]) {
  return pairs.slice(0, 10).map(([k, v]) => ({ type: 'mrkdwn' as const, text: `*${k}*\n${v}` }));
}

function footer(credits: Credits, extra?: string): AnyMessageBlock {
  const parts = ['StalkChain'];
  if (extra) parts.push(extra);
  if (typeof credits?.charged === 'number') parts.push(`${num(credits.charged)} credits`);
  return { type: 'context', elements: [{ type: 'mrkdwn', text: parts.join(' · ') }] };
}

function linkButtons(links: [string, string][]): AnyMessageBlock {
  return {
    type: 'actions',
    elements: links.map(([text, url], i) => ({
      type: 'button' as const,
      text: { type: 'plain_text' as const, text },
      url,
      action_id: `link_${i}`,
    })),
  };
}

// ---------- token ----------

export interface TokenQuality {
  token: string;
  found?: boolean;
  symbol?: string | null;
  verified?: boolean;
  organicScore?: number | null;
  organicScoreLabel?: string | null;
  tags?: string[];
  holders?: number | null;
  marketCapUsd?: number | null;
  liquidityUsd?: number | null;
  audit?: {
    mintAuthorityDisabled?: boolean | null;
    freezeAuthorityDisabled?: boolean | null;
    topHoldersPercent?: number | null;
    devBalancePercent?: number | null;
    tokensMintedByDev?: number | null;
  };
  organicVolumeShare?: Record<string, number | null>;
  partial?: boolean;
}

export function solanaTokenBlocks(q: TokenQuality, credits?: Credits): Blocks {
  const mint = q.token;
  if (q.found === false) {
    return [
      { type: 'section', text: { type: 'mrkdwn', text: `StalkChain has no quality data for \`${esc(mint)}\` yet.` } },
      footer(credits),
    ];
  }
  const name = q.symbol ? `$${q.symbol}` : short(mint);
  const score =
    typeof q.organicScore === 'number'
      ? `${q.organicScore.toFixed(0)}/100${q.organicScoreLabel ? ` (${esc(q.organicScoreLabel)})` : ''}`
      : 'n/a';
  const a = q.audit ?? {};
  const blocks: Blocks = [
    { type: 'header', text: { type: 'plain_text', text: `${name} · Solana token`.slice(0, 150) } },
    {
      type: 'section',
      fields: fields([
        ['Organic score', score],
        ['Verified', yesNo(q.verified)],
        ['Market cap', usd(q.marketCapUsd)],
        ['Liquidity', usd(q.liquidityUsd)],
        ['Holders', num(q.holders)],
        ['Organic volume 24h', pct(q.organicVolumeShare?.['24h'])],
        ['Mint authority', yesNo(a.mintAuthorityDisabled, 'Revoked', 'Live')],
        ['Freeze authority', yesNo(a.freezeAuthorityDisabled, 'Revoked', 'Live')],
        ['Top holders', pct(a.topHoldersPercent)],
        ['Developer holds', pct(a.devBalancePercent)],
      ]),
    },
  ];
  if (q.tags?.length) {
    blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: `Tags: ${q.tags.slice(0, 8).map(esc).join(', ')}` }] });
  }
  blocks.push(
    linkButtons([
      ['Open on StalkChain', `${SITE}/token/${mint}`],
      ['Solscan', `https://solscan.io/token/${mint}`],
      ['DexScreener', `https://dexscreener.com/solana/${mint}`],
    ]),
    footer(credits, q.partial ? `\`${short(mint)}\` · partial data` : `\`${short(mint)}\``),
  );
  return blocks;
}

export interface TokenInfo {
  chain: string;
  chainLabel?: string | null;
  address: string;
  name?: string | null;
  symbol?: string | null;
  priceUsd?: number | null;
  marketCapUsd?: number | null;
  fdvUsd?: number | null;
  liquidityUsd?: number | null;
  decimals?: number | null;
}

const DEXSCREENER_SLUG: Partial<Record<EvmChain, string>> = {
  ethereum: 'ethereum',
  base: 'base',
  bsc: 'bsc',
  monad: 'monad',
  hyperliquid: 'hyperevm',
  robinhood: 'robinhood',
};

export function evmTokenBlocks(t: TokenInfo, chain: EvmChain, credits?: Credits): Blocks {
  const label = t.chainLabel ?? chain;
  const title = t.symbol ? `$${t.symbol}${t.name ? ` (${t.name})` : ''}` : short(t.address);
  const dex = DEXSCREENER_SLUG[chain];
  const links: [string, string][] = [['Open on StalkChain', `${SITE}/token/${t.address}?chain=${chain}`]];
  if (dex) links.push(['DexScreener', `https://dexscreener.com/${dex}/${t.address}`]);
  return [
    { type: 'header', text: { type: 'plain_text', text: `${title} · ${label}`.slice(0, 150) } },
    {
      type: 'section',
      fields: fields([
        ['Price', usd(t.priceUsd)],
        ['Market cap', usd(t.marketCapUsd)],
        ['FDV', usd(t.fdvUsd)],
        ['Liquidity', usd(t.liquidityUsd)],
      ]),
    },
    linkButtons(links),
    footer(credits, `\`${short(t.address)}\``),
  ];
}

// ---------- trader ----------

export interface TraderReport {
  identity?: {
    handle?: string;
    displayName?: string | null;
    verified?: boolean;
    wallets?: { solana?: string[] | string | null; evm?: string[] | string | null };
    pnlUsd?: number | null;
    volumeUsd?: number | null;
    trades?: number | null;
    followers?: number | null;
    twitter?: string | null;
  } | null;
  portfolio?: {
    totalValueUsd?: number | null;
    positions?: number | null;
    topHoldings?: { symbol?: string; valueUsd?: number; portfolioPct?: number; chain?: string }[];
  } | null;
  closedPositions?: {
    closedSampled?: number;
    wins?: number;
    losses?: number;
    winRatePct?: number | null;
    realizedPnlUsdSampled?: number | null;
    best?: { token?: string; realizedPnlUsd?: number } | null;
    worst?: { token?: string; realizedPnlUsd?: number } | null;
  } | null;
}

function asList(v: string[] | string | null | undefined): string[] {
  return Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [];
}

export function traderBlocks(handle: string, r: TraderReport, credits?: Credits): Blocks {
  const id = r.identity;
  if (!id) {
    return [
      { type: 'section', text: { type: 'mrkdwn', text: `No tracked trader found for \`${esc(handle)}\`.` } },
      footer(credits),
    ];
  }
  const shown = id.handle ?? handle;
  const cp = r.closedPositions;
  const winRate =
    cp && typeof cp.winRatePct === 'number' ? `${pct(cp.winRatePct, 0)} (${num(cp.wins)}W / ${num(cp.losses)}L)` : 'n/a';
  const blocks: Blocks = [
    {
      type: 'header',
      text: { type: 'plain_text', text: `@${shown}${id.displayName ? ` · ${id.displayName}` : ''}`.slice(0, 150) },
    },
    {
      type: 'section',
      fields: fields([
        ['PnL', signedUsd(id.pnlUsd)],
        ['Win rate', winRate],
        ['Volume', usd(id.volumeUsd)],
        ['Trades', num(id.trades)],
        ['Portfolio', usd(r.portfolio?.totalValueUsd)],
        ['Followers', num(id.followers)],
        ['Best close', cp?.best ? `${esc(cp.best.token ?? '?')} ${signedUsd(cp.best.realizedPnlUsd)}` : 'n/a'],
        ['Worst close', cp?.worst ? `${esc(cp.worst.token ?? '?')} ${signedUsd(cp.worst.realizedPnlUsd)}` : 'n/a'],
      ]),
    },
  ];
  const holdings = r.portfolio?.topHoldings ?? [];
  if (holdings.length) {
    const lines = holdings
      .slice(0, 5)
      .map((h) => `• *${esc(h.symbol ?? '?')}* ${usd(h.valueUsd)}${typeof h.portfolioPct === 'number' ? ` (${pct(h.portfolioPct, 0)})` : ''}`);
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*Top holdings*\n${lines.join('\n')}` } });
  }
  const wallets = [...asList(id.wallets?.solana), ...asList(id.wallets?.evm)];
  if (wallets.length) {
    blocks.push(linkButtons(wallets.slice(0, 3).map((w): [string, string] => [`Wallet ${short(w)}`, `${SITE}/wallet/${w}`])));
  }
  blocks.push(footer(credits, cp?.closedSampled ? `win rate over ${num(cp.closedSampled)} closed positions` : undefined));
  return blocks;
}

// ---------- wallet ----------

export interface WalletPortfolio {
  wallet: string;
  totalValueUsd?: number;
  holdingCount?: number;
  byChain?: { chain: string; chainLabel?: string; valueUsd?: number }[];
  holdings?: { chainLabel?: string; chain?: string; symbol?: string; valueUsd?: number; portfolioPct?: number }[];
  failedChains?: { chain: string }[];
  partial?: boolean;
}

export function walletBlocks(p: WalletPortfolio, credits?: Credits): Blocks {
  const chains = (p.byChain ?? [])
    .filter((c) => (c.valueUsd ?? 0) > 0)
    .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
    .slice(0, 4)
    .map((c) => `${c.chainLabel ?? c.chain} ${usd(c.valueUsd)}`);
  const blocks: Blocks = [
    { type: 'header', text: { type: 'plain_text', text: `Wallet ${short(p.wallet)}` } },
    {
      type: 'section',
      fields: fields([
        ['Total value', usd(p.totalValueUsd)],
        ['Tokens', num(p.holdingCount ?? p.holdings?.length)],
        ['By chain', chains.length ? chains.join('\n') : 'n/a'],
      ]),
    },
  ];
  const top = [...(p.holdings ?? [])].sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0)).slice(0, 8);
  if (top.length) {
    const lines = top.map(
      (h) =>
        `• *${esc(h.symbol ?? '?')}* ${usd(h.valueUsd)}${typeof h.portfolioPct === 'number' ? ` (${pct(h.portfolioPct, 0)})` : ''} · ${esc(h.chainLabel ?? h.chain ?? '')}`,
    );
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*Top holdings*\n${lines.join('\n')}` } });
  }
  const failed = p.failedChains?.map((c) => c.chain) ?? [];
  blocks.push(
    linkButtons([['Open on StalkChain', `${SITE}/wallet/${p.wallet}`]]),
    footer(credits, failed.length ? `could not read ${failed.join(', ')}` : `\`${short(p.wallet)}\``),
  );
  return blocks;
}

// ---------- help, errors ----------

export function helpBlocks(): Blocks {
  const lines = [
    '*StalkChain commands*',
    `\`/stalkchain token ${esc('<mint>')}\`: quality card for a Solana token`,
    `\`/stalkchain token ${esc('<0x address> [chain]')}\`: price and market cap for an EVM token (chain: ethereum, base, bsc, robinhood, monad, hyperliquid; default ethereum)`,
    `\`/stalkchain trader ${esc('<handle>')}\`: a tracked trader’s track record`,
    `\`/stalkchain wallet ${esc('<address>')}\`: what a Solana or EVM wallet holds`,
    '',
    'Token links from stalkchain.com, DexScreener and Solscan get a card automatically. Open the StalkChain app’s *Home* tab to connect your API key and pick an alerts channel.',
  ];
  return [{ type: 'section', text: { type: 'mrkdwn', text: lines.join('\n') } }];
}

export function errorBlocks(message: string, nextSteps: string[] = []): Blocks {
  const steps = nextSteps.length ? `\n${nextSteps.slice(0, 3).map((s) => `• ${esc(s)}`).join('\n')}` : '';
  return [{ type: 'section', text: { type: 'mrkdwn', text: `${esc(message)}${steps}` } }];
}

export function notConnectedBlocks(): Blocks {
  return errorBlocks(
    'This workspace has not connected a StalkChain API key yet. Open the StalkChain app in the sidebar, go to its Home tab and choose “Connect API key”.',
  );
}

// ---------- alerts ----------

export interface AlertView {
  id: string;
  kind: string;
  token: string;
  chain?: string;
  symbol?: string | null;
  priceUsd?: number | null;
  status: 'active' | 'fired' | 'failed' | string;
  firedAt?: string | null;
  firedDetail?: string | null;
  note?: string | null;
}

const KIND_LABEL: Record<string, string> = {
  price_above: 'Price above',
  price_below: 'Price below',
  smart_money_buy: 'Smart money buying',
  insider_moves_supply: 'Insider moved supply',
  insider_buy_back: 'Insider buy-back',
  cluster_grows: 'Cluster growing',
  cluster_sells: 'Cluster selling',
  lock_ending: 'Lock ending',
  liquidity_drop: 'Liquidity drop',
};

export function firedAlertBlocks(a: AlertView): { text: string; blocks: Blocks } {
  const label = KIND_LABEL[a.kind] ?? a.kind;
  const name = a.symbol ? `$${a.symbol}` : short(a.token);
  const text = `StalkChain alert: ${label} on ${name}`;
  const detail = a.firedDetail ? `\n${esc(a.firedDetail)}` : '';
  const target = a.priceUsd ? ` at ${usd(a.priceUsd)}` : '';
  const tokenUrl = a.chain && a.chain !== 'solana' ? `${SITE}/token/${a.token}?chain=${a.chain}` : `${SITE}/token/${a.token}`;
  return {
    text,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `*${esc(label)}${target}: ${esc(name)}*${detail}` } },
      ...(a.note ? [{ type: 'context' as const, elements: [{ type: 'mrkdwn' as const, text: esc(a.note) }] }] : []),
      linkButtons([['Open token', tokenUrl]]),
      footer(undefined, a.firedAt ? `fired ${a.firedAt.replace('T', ' ').slice(0, 16)} UTC` : undefined),
    ],
  };
}

export interface FeedItem {
  eventId: string;
  alertType: string;
  trader?: string;
  token?: string;
  tokenAddress?: string;
  chain?: string;
  usdValue?: number;
  tradeUsd?: number;
  text?: string;
  ts?: number;
}

export function feedItemBlocks(f: FeedItem): { text: string; blocks: Blocks } {
  const text = f.text ?? `${f.trader ?? 'A trader'} ${f.alertType} ${f.token ? `$${f.token}` : ''}`.trim();
  const size = typeof f.tradeUsd === 'number' ? ` · ${usd(f.tradeUsd)}` : '';
  const blocks: Blocks = [
    { type: 'section', text: { type: 'mrkdwn', text: `*${esc(f.alertType)}*: ${esc(text)}${size}${f.chain ? ` · ${esc(f.chain)}` : ''}` } },
  ];
  return { text, blocks };
}

// ---------- App Home + settings modal ----------

export interface HomeState {
  connected: boolean;
  keyHint?: string;
  credits?: number;
  alertsChannel?: string;
  unfurls: boolean;
  feedEnabled: boolean;
  feedMinUsd?: number;
  canEdit: boolean;
}

export function homeView(s: HomeState): HomeTabView {
  const status = s.connected
    ? `*API key:* connected (${esc(s.keyHint ?? 'sc_…')})${typeof s.credits === 'number' ? ` · ${num(s.credits)} credits left` : ''}`
    : `*API key:* not connected. Create one at <${DASHBOARD}|data.stalkchain.com/dashboard>.`;
  const alerts = s.alertsChannel ? `<#${s.alertsChannel}>` : 'not set';
  const feed = s.feedEnabled ? `on${s.feedMinUsd ? ` (trades of ${usd(s.feedMinUsd)} or more)` : ''}` : 'off';
  return {
    type: 'home',
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: 'StalkChain for Slack' } },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: 'Smart-money crypto research in your channels. StalkChain is read-only: it never trades and never reads your messages.',
        },
      },
      { type: 'divider' },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: [
            status,
            `*Alerts channel:* ${alerts}`,
            `*Link cards:* ${s.unfurls ? 'on' : 'off'}`,
            `*Live trader feed:* ${feed}`,
          ].join('\n'),
        },
      },
      s.canEdit
        ? {
            type: 'actions',
            elements: [
              {
                type: 'button',
                style: 'primary',
                action_id: 'open_settings',
                text: { type: 'plain_text', text: s.connected ? 'Edit settings' : 'Connect API key' },
              },
              ...(s.connected
                ? [
                    {
                      type: 'button' as const,
                      style: 'danger' as const,
                      action_id: 'disconnect',
                      text: { type: 'plain_text' as const, text: 'Disconnect' },
                      confirm: {
                        title: { type: 'plain_text' as const, text: 'Disconnect StalkChain?' },
                        text: { type: 'plain_text' as const, text: 'This deletes the stored API key. Lookups and alerts stop until a key is connected again.' },
                        confirm: { type: 'plain_text' as const, text: 'Disconnect' },
                        deny: { type: 'plain_text' as const, text: 'Cancel' },
                      },
                    },
                  ]
                : []),
            ],
          }
        : {
            type: 'context',
            elements: [{ type: 'mrkdwn', text: 'Only workspace admins and the person who installed StalkChain can change these settings.' }],
          },
      { type: 'divider' },
      ...(helpBlocks() as HomeTabView['blocks']),
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: 'Alerts: create them on StalkChain (for example with the `stalkchain_alert_create` tool); fired alerts are posted to the alerts channel within 5 minutes. Checking alerts is free. The live trader feed costs 125 credits per check, every 5 minutes. Lookups and link cards cost what the StalkChain tool costs (usually 250 credits; trader reports 1,000).',
          },
        ],
      },
    ],
  };
}

export const SETTINGS_CALLBACK = 'stalkchain_settings';

export function settingsModal(current: { alertsChannel?: string; unfurls: boolean; feedEnabled: boolean; feedMinUsd?: number; connected: boolean }): ModalView {
  const unfurlOption = { text: { type: 'plain_text' as const, text: 'Add a card to token links' }, value: 'unfurls' };
  const feedOption = { text: { type: 'plain_text' as const, text: 'Post the live trader feed (125 credits per check)' }, value: 'feed' };
  const initialOptions = [...(current.unfurls ? [unfurlOption] : []), ...(current.feedEnabled ? [feedOption] : [])];
  return {
    type: 'modal',
    callback_id: SETTINGS_CALLBACK,
    title: { type: 'plain_text', text: 'StalkChain settings' },
    submit: { type: 'plain_text', text: 'Save' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: [
      {
        type: 'input',
        block_id: 'api_key',
        optional: current.connected,
        label: { type: 'plain_text', text: 'StalkChain API key' },
        hint: {
          type: 'plain_text',
          text: current.connected
            ? 'Leave empty to keep the connected key. Keys start with sc_ and come from data.stalkchain.com/dashboard.'
            : 'Starts with sc_. Create one at data.stalkchain.com/dashboard. It is stored encrypted and never shown again.',
        },
        element: { type: 'plain_text_input', action_id: 'value', placeholder: { type: 'plain_text', text: 'sc_...' } },
      },
      {
        type: 'input',
        block_id: 'alerts_channel',
        optional: true,
        label: { type: 'plain_text', text: 'Alerts channel' },
        hint: { type: 'plain_text', text: 'Fired StalkChain alerts are posted here. For a private channel, invite @StalkChain first.' },
        element: {
          type: 'conversations_select',
          action_id: 'value',
          ...(current.alertsChannel ? { initial_conversation: current.alertsChannel } : {}),
          filter: { include: ['public', 'private'], exclude_bot_users: true, exclude_external_shared_channels: false },
        },
      },
      {
        type: 'input',
        block_id: 'options',
        optional: true,
        label: { type: 'plain_text', text: 'Options' },
        element: {
          type: 'checkboxes',
          action_id: 'value',
          options: [unfurlOption, feedOption],
          ...(initialOptions.length ? { initial_options: initialOptions } : {}),
        },
      },
      {
        type: 'input',
        block_id: 'feed_min_usd',
        optional: true,
        label: { type: 'plain_text', text: 'Live feed: minimum trade size (USD)' },
        element: {
          type: 'number_input',
          action_id: 'value',
          is_decimal_allowed: false,
          min_value: '0',
          ...(current.feedMinUsd ? { initial_value: String(current.feedMinUsd) } : {}),
        },
      },
    ],
  };
}
