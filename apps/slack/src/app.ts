// Slack app: slash command, link unfurls, App Home settings and uninstall cleanup.
// Request signatures (X-Slack-Signature) are verified by SlackOAuthApp before any handler runs.
import { KVInstallationStore, KVStateStore, SlackAPIClient, SlackOAuthApp } from 'slack-cloudflare-workers';
import type { LinkUnfurls } from 'slack-cloudflare-workers';
import { helpBlocks, homeView, notConnectedBlocks, settingsModal, SETTINGS_CALLBACK, errorBlocks } from './blocks';
import type { Env } from './env';
import { lookupErrorBlocks, runLookup, tokenBlocks } from './lookups';
import { parseCommand, tokenFromUrl } from './parse';
import { deleteTeam, getApiKey, getSettings, putSettings, sealApiKey, type TeamSettings } from './settings';
import { StalkChain, StalkChainError } from './stalkchain';

export const ROUTES = {
  events: '/slack/events',
  oauth: { start: '/slack/install', callback: '/slack/oauth_redirect' },
};

const API_KEY_PATTERN = /^sc_[A-Za-z0-9_-]{8,200}$/;
const MAX_UNFURLS = 3;
export const NOT_INSTALLED_TEXT = 'StalkChain is not installed in this workspace any more. Reinstall it from https://slack.stalkchain.com/.';

export function installationStore(env: Env): KVInstallationStore<Env> {
  return new KVInstallationStore(env, env.SLACK_INSTALLATIONS);
}

function stalkchain(env: Env, apiKey: string): StalkChain {
  return new StalkChain(apiKey, env.STALKCHAIN_BASE_URL);
}

/** Workspace admins/owners and the installing user may change settings. */
async function canEdit(env: Env, client: SlackAPIClient, teamId: string, userId: string): Promise<boolean> {
  const install = await installationStore(env).findBotInstallation({ teamId });
  if (install?.user_id === userId) return true;
  const info = await client.users.info({ user: userId });
  const u = info.user;
  return Boolean(u?.is_admin || u?.is_owner || u?.is_primary_owner);
}

async function publishHome(env: Env, client: SlackAPIClient, teamId: string, userId: string): Promise<void> {
  const settings = await getSettings(env, teamId);
  let credits: number | undefined;
  const apiKey = await getApiKey(env, teamId, settings);
  if (apiKey) {
    try {
      credits = (await stalkchain(env, apiKey).me()).data?.credits;
    } catch (e) {
      // The balance is decoration on the Home tab; the key's status shows on the next lookup.
      console.warn(`me() failed for team ${teamId}: ${e}`);
    }
  }
  await client.views.publish({
    user_id: userId,
    view: homeView({
      connected: Boolean(settings.apiKeyEnc),
      keyHint: settings.keyHint,
      credits,
      alertsChannel: settings.alertsChannel,
      unfurls: settings.unfurls,
      feedEnabled: settings.feedEnabled,
      feedMinUsd: settings.feedMinUsd,
      canEdit: await canEdit(env, client, teamId, userId),
    }),
  });
}

type ViewValues = Record<string, Record<string, { value?: string | null; selected_conversation?: string | null; selected_options?: { value: string }[] }>>;

export function createApp(env: Env): SlackOAuthApp<Env> {
  const app = new SlackOAuthApp({
    env,
    installationStore: installationStore(env),
    stateStore: new KVStateStore(env.SLACK_OAUTH_STATES),
    routes: ROUTES,
    // A workspace whose installation is gone (uninstalled, token revoked) gets a reinstall
    // hint instead of a 500, which Slack would retry and show as "dispatch_failed".
    authorizeErrorHandler: async ({ request, error }) => {
      // error.message includes a token prefix; log only the team.
      console.warn(`authorize failed for team ${request.context.teamId} (${error.name})`);
      return Response.json({ response_type: 'ephemeral', text: NOT_INSTALLED_TEXT });
    },
  });

  // ---- /stalkchain ----
  app.command(
    '/stalkchain',
    async ({ payload }) => {
      const cmd = parseCommand(payload.text ?? '');
      if (cmd.type === 'help') return { response_type: 'ephemeral', text: 'StalkChain commands', blocks: helpBlocks() };
      if (cmd.type === 'invalid') return { response_type: 'ephemeral', text: cmd.message, blocks: errorBlocks(cmd.message) };
      return '';
    },
    async ({ payload, context }) => {
      const cmd = parseCommand(payload.text ?? '');
      if (cmd.type === 'help' || cmd.type === 'invalid') return;
      const apiKey = await getApiKey(env, payload.team_id);
      if (!apiKey) {
        await context.respond({ response_type: 'ephemeral', text: 'Connect a StalkChain API key first', blocks: notConnectedBlocks() });
        return;
      }
      try {
        const blocks = await runLookup(stalkchain(env, apiKey), cmd);
        await context.respond({ response_type: 'in_channel', text: `StalkChain ${cmd.type} lookup`, blocks });
      } catch (e) {
        await context.respond({ response_type: 'ephemeral', text: 'StalkChain lookup failed', blocks: lookupErrorBlocks(e) });
      }
    },
  );

  // ---- link unfurls ----
  app.event('link_shared', async ({ payload, context }) => {
    const teamId = context.teamId;
    if (!teamId) return;
    const settings = await getSettings(env, teamId);
    if (!settings.unfurls) return;
    const apiKey = await getApiKey(env, teamId, settings);
    if (!apiKey) return;
    const client = stalkchain(env, apiKey);
    const unfurls: LinkUnfurls = {};
    for (const link of payload.links.slice(0, MAX_UNFURLS)) {
      const token = tokenFromUrl(link.url);
      if (!token) continue;
      try {
        unfurls[link.url] = { blocks: await tokenBlocks(client, token) };
      } catch (e) {
        // No card for this link (e.g. a DexScreener pool address, or the key is out of credits).
        console.warn(`unfurl failed for ${link.url}: ${e instanceof StalkChainError ? e.code : e}`);
      }
    }
    if (!Object.keys(unfurls).length) return;
    if (payload.unfurl_id && payload.source) {
      await context.client.chat.unfurl({ unfurl_id: payload.unfurl_id, source: payload.source as 'composer' | 'conversations_history', unfurls });
    } else {
      await context.client.chat.unfurl({ channel: payload.channel, ts: payload.message_ts, unfurls });
    }
  });

  // ---- App Home ----
  app.event('app_home_opened', async ({ payload, context }) => {
    if (payload.tab !== 'home' || !context.teamId) return;
    await publishHome(env, context.client, context.teamId, payload.user);
  });

  app.action(
    'open_settings',
    async () => {},
    async ({ payload, context }) => {
      const teamId = context.teamId!;
      if (!(await canEdit(env, context.client, teamId, payload.user.id))) return;
      const s = await getSettings(env, teamId);
      await context.client.views.open({
        trigger_id: payload.trigger_id,
        view: settingsModal({ ...s, connected: Boolean(s.apiKeyEnc) }),
      });
    },
  );

  app.action(
    'disconnect',
    async () => {},
    async ({ payload, context }) => {
      const teamId = context.teamId!;
      if (!(await canEdit(env, context.client, teamId, payload.user.id))) return;
      const s = await getSettings(env, teamId);
      delete s.apiKeyEnc;
      delete s.keyHint;
      await putSettings(env, teamId, { ...s, updatedBy: payload.user.id, updatedAt: new Date().toISOString() });
      await publishHome(env, context.client, teamId, payload.user.id);
    },
  );

  app.viewSubmission(
    SETTINGS_CALLBACK,
    async ({ payload, context }) => {
      const teamId = context.teamId!;
      const userId = payload.user.id;
      if (!(await canEdit(env, context.client, teamId, userId))) {
        return { response_action: 'errors', errors: { api_key: 'Only workspace admins and the installer can change StalkChain settings.' } };
      }
      const values = payload.view.state.values as unknown as ViewValues;
      const apiKey = values.api_key?.value?.value?.trim() ?? '';
      const current = await getSettings(env, teamId);
      if (!apiKey && !current.apiKeyEnc) {
        return { response_action: 'errors', errors: { api_key: 'Paste a StalkChain API key (sc_...).' } };
      }
      let sealed: Pick<TeamSettings, 'apiKeyEnc' | 'keyHint'> = {};
      if (apiKey) {
        if (!API_KEY_PATTERN.test(apiKey)) {
          return { response_action: 'errors', errors: { api_key: 'StalkChain keys start with sc_.' } };
        }
        try {
          await stalkchain(env, apiKey).me();
        } catch (e) {
          const msg =
            e instanceof StalkChainError && (e.status === 401 || e.status === 403)
              ? 'StalkChain did not accept this key.'
              : 'Could not reach StalkChain to check the key. Try again.';
          return { response_action: 'errors', errors: { api_key: msg } };
        }
        sealed = await sealApiKey(env, teamId, apiKey);
      }
      const options = new Set((values.options?.value?.selected_options ?? []).map((o) => o.value));
      const alertsChannel = values.alerts_channel?.value?.selected_conversation ?? undefined;
      const minUsdRaw = values.feed_min_usd?.value?.value;
      const feedEnabled = options.has('feed');
      const next: TeamSettings = {
        ...current,
        ...sealed,
        alertsChannel,
        unfurls: options.has('unfurls'),
        feedEnabled,
        feedMinUsd: minUsdRaw ? Number(minUsdRaw) : undefined,
        // A new channel starts from now: alerts that fired earlier are recorded, not posted.
        alertsPrimed: alertsChannel === current.alertsChannel ? current.alertsPrimed : false,
        feedSince: feedEnabled && current.feedEnabled ? current.feedSince : undefined,
        updatedBy: userId,
        updatedAt: new Date().toISOString(),
      };
      await putSettings(env, teamId, next);
      return '';
    },
    async ({ payload, context }) => {
      await publishHome(env, context.client, context.teamId!, payload.user.id);
    },
  );

  // ---- uninstall: delete tokens and the stored StalkChain key ----
  app.event('app_uninstalled', async ({ context }) => {
    if (!context.teamId) return;
    await installationStore(env).deleteAll({ teamId: context.teamId, enterpriseId: context.enterpriseId });
    await deleteTeam(env, context.teamId);
  });

  app.event('tokens_revoked', async ({ payload, context }) => {
    if (!context.teamId || !payload.tokens.bot?.length) return;
    await installationStore(env).deleteBotInstallation({ teamId: context.teamId, enterpriseId: context.enterpriseId });
  });

  return app;
}

