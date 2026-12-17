import { itemsFromAlertList, itemsFromFeed, newestTs, type AlertItem } from './alerts';
import type { Deps } from './deps';
import type { LinearOps } from './linear';
import { mentionKey, type Mention } from './mentions';
import { accessTokenFor } from './oauth';
import { research } from './research';
import { dataOf } from './stalkchain';
import type { OrgRecord } from './store';

/** Feed polls are capped at the tool's listed price. */
export const FEED_MAX_CREDITS = 125;
const MAX_ISSUES_PER_RUN = 20;

export interface Ready {
  org: OrgRecord;
  linear: LinearOps;
  apiKey: string;
}

/** Load what a workspace needs to act: a live Linear token and its own StalkChain key. */
export async function ready(deps: Deps, org: OrgRecord): Promise<Ready | null> {
  const apiKey = await deps.store.stalkchainKey(org);
  if (!apiKey) return null;
  const token = await accessTokenFor(deps.env, deps.store, org, deps.fetch);
  if (!token) return null;
  return { org, linear: deps.linear(token), apiKey };
}

/** Create one issue per new alert in the chosen team with the StalkChain label. Returns how many were created. */
export async function createIssues(deps: Deps, r: Ready, items: AlertItem[]): Promise<number> {
  const { org, linear } = r;
  if (!org.teamId) return 0;
  let created = 0;
  for (const item of items.slice(0, MAX_ISSUES_PER_RUN)) {
    const key = `${org.orgId}:${item.dedupeKey}`;
    if (await deps.store.seen(key)) continue;
    if (!org.labelId) {
      org.labelId = await linear.ensureLabel(org.teamId);
      await deps.store.putOrg(org);
    }
    await linear.createIssue({ teamId: org.teamId, title: item.title, description: item.description, labelIds: [org.labelId] });
    await deps.store.markSeen(key);
    created++;
  }
  return created;
}

/** One cron tick for one workspace: fired user alerts (free), then the live feed if switched on. */
export async function pollOrg(deps: Deps, org: OrgRecord): Promise<number> {
  if (!org.teamId) return 0;
  const r = await ready(deps, org);
  if (!r) return 0;
  const sc = deps.stalkchain(r.apiKey);
  let created = await createIssues(deps, r, itemsFromAlertList(await sc.call('stalkchain_alert_list', {}), org.alertsSince));

  if (org.feed.enabled) {
    if (!org.feedCursor) {
      // First poll after switching on: start from now instead of backfilling 100 old items.
      org.feedCursor = new Date().toISOString();
      await deps.store.putOrg(org);
      return created;
    }
    const args: Record<string, unknown> = { since: org.feedCursor, limit: 50 };
    if (org.feed.type) args.type = org.feed.type;
    if (org.feed.chain) args.chain = org.feed.chain;
    if (org.feed.trader) args.trader = org.feed.trader;
    if (org.feed.minUsd !== undefined) args.minUsd = org.feed.minUsd;
    const body = await sc.call('stalkchain_fomo_alerts', args, { maxCredits: FEED_MAX_CREDITS });
    created += await createIssues(deps, r, itemsFromFeed(dataOf(body)));
    const newest = newestTs(body);
    if (newest && newest > org.feedCursor) {
      org.feedCursor = newest;
      await deps.store.putOrg(org);
    }
  }
  return created;
}

/** Comment (and, for tokens, attach) StalkChain research on an issue, once per issue and mention. */
export async function enrichIssue(deps: Deps, r: Ready, issueId: string, mentions: Mention[]): Promise<number> {
  const sc = deps.stalkchain(r.apiKey);
  let done = 0;
  for (const m of mentions) {
    const key = `${r.org.orgId}:enriched:${issueId}:${mentionKey(m)}`;
    if (await deps.store.seen(key)) continue;
    // Mark first: a slow or failing lookup must not be retried on every edit and charged again.
    await deps.store.markSeen(key);
    const res = await research(sc, m);
    await r.linear.createComment(issueId, res.comment);
    if (res.attachment) await r.linear.createAttachment({ issueId, ...res.attachment });
    done++;
  }
  return done;
}
