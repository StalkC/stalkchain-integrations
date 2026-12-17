// Cron: post each workspace's newly fired StalkChain alerts (and, if enabled, the live
// trader feed) to its alerts channel. Every item is posted once, keyed in TEAM_SETTINGS.
import { SlackAPIClient } from 'slack-cloudflare-workers';
import { feedItemBlocks, firedAlertBlocks, type AlertView, type FeedItem } from './blocks';
import { installationStore } from './app';
import type { Env } from './env';
import { getApiKey, getSettings, listTeams, markSeen, putSettings, type TeamSettings } from './settings';
import { StalkChain } from './stalkchain';

export interface PollResult {
  teamId: string;
  posted: number;
  skipped?: string;
}

async function patchSettings(env: Env, teamId: string, patch: Partial<TeamSettings>): Promise<void> {
  // Re-read so a settings save made while this poll ran is kept.
  await putSettings(env, teamId, { ...(await getSettings(env, teamId)), ...patch });
}

export async function pollTeam(env: Env, teamId: string, now = Date.now()): Promise<PollResult> {
  const settings = await getSettings(env, teamId);
  if (!settings.alertsChannel) return { teamId, posted: 0, skipped: 'no alerts channel' };
  const apiKey = await getApiKey(env, teamId, settings);
  if (!apiKey) return { teamId, posted: 0, skipped: 'no api key' };
  const install = await installationStore(env).findBotInstallation({ teamId });
  if (!install?.bot_token) return { teamId, posted: 0, skipped: 'not installed' };

  const slack = new SlackAPIClient(install.bot_token);
  const sc = new StalkChain(apiKey, env.STALKCHAIN_BASE_URL);
  const channel = settings.alertsChannel;
  let posted = 0;

  // Fired alerts: stalkchain_alert_list is free and returns the newest 50.
  const list = await sc.call<{ alerts?: AlertView[] }>('stalkchain_alert_list', {});
  const fired = (list.data?.alerts ?? [])
    .filter((a) => (a.status === 'fired' || a.status === 'failed') && a.firedAt)
    .sort((a, b) => String(a.firedAt).localeCompare(String(b.firedAt)));
  for (const alert of fired) {
    const isNew = await markSeen(env, teamId, `alert:${alert.id}:${alert.firedAt}`);
    if (!isNew || !settings.alertsPrimed) continue;
    await slack.chat.postMessage({ channel, ...firedAlertBlocks(alert), unfurl_links: false });
    posted++;
  }
  if (!settings.alertsPrimed) await patchSettings(env, teamId, { alertsPrimed: true });

  // Live trader feed (opt-in, 125 credits per check).
  if (settings.feedEnabled) {
    if (!settings.feedSince) {
      await patchSettings(env, teamId, { feedSince: now });
    } else {
      const args: Record<string, unknown> = { since: settings.feedSince, limit: 50 };
      if (settings.feedMinUsd) args.minUsd = settings.feedMinUsd;
      const feed = await sc.call<{ alerts?: FeedItem[] }>('stalkchain_fomo_alerts', args);
      const items = [...(feed.data?.alerts ?? [])].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
      let since = settings.feedSince;
      for (const item of items) {
        since = Math.max(since, item.ts ?? since);
        if (!item.eventId || !(await markSeen(env, teamId, `feed:${item.eventId}`))) continue;
        await slack.chat.postMessage({ channel, ...feedItemBlocks(item), unfurl_links: false });
        posted++;
      }
      if (since !== settings.feedSince) await patchSettings(env, teamId, { feedSince: since });
    }
  }
  return { teamId, posted };
}

export async function pollAllTeams(env: Env): Promise<PollResult[]> {
  const results: PollResult[] = [];
  for (const teamId of await listTeams(env)) {
    try {
      results.push(await pollTeam(env, teamId));
    } catch (e) {
      // One workspace's bad key or removed channel must not stop the others; it is retried next run.
      console.error(`alert poll failed for team ${teamId}: ${e}`);
      results.push({ teamId, posted: 0, skipped: `error: ${e}` });
    }
  }
  return results;
}
