// Slash commands. Discord wants an answer within 3 seconds, so anything that calls StalkChain is
// acknowledged at once ("StalkChain is thinking…") and the answer replaces it when it is ready.
import { connectUrl, TICKET_MINUTES } from './connect';
import type { Env } from './env';
import { deleteKey, loadKey, type Owner } from './keys';
import { lookupError, parseLookup, runLookup, type Options } from './lookups';
import { errorMessage, helpMessage, noticeMessage, notConnectedMessage, type Message } from './messages';
import { num } from './format';
import { StalkChain } from './stalkchain';

export interface Interaction {
  /** 1 PING, 2 APPLICATION_COMMAND. The app registers nothing that sends other types. */
  type: number;
  application_id: string;
  token: string;
  guild_id?: string;
  member?: { user: DiscordUser; permissions: string };
  user?: DiscordUser;
  /** "0" is the server the app is installed in, "1" the user who installed it. */
  authorizing_integration_owners?: Record<string, string>;
  data?: { name: string; options?: { name: string; options?: { name: string; value: string | number | boolean }[] }[] };
}
interface DiscordUser {
  id: string;
  username: string;
}

const PONG = 1;
const CHANNEL_MESSAGE = 4;
const DEFERRED_CHANNEL_MESSAGE = 5;
const EPHEMERAL = 64;
const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

const reply = (message: Message) => Response.json({ type: CHANNEL_MESSAGE, data: { ...message, flags: EPHEMERAL } });
const thinking = (isPrivate: boolean) => Response.json({ type: DEFERRED_CHANNEL_MESSAGE, data: isPrivate ? { flags: EPHEMERAL } : {} });

export function installUrl(env: Env): string {
  return `https://discord.com/oauth2/authorize?client_id=${env.DISCORD_APPLICATION_ID}`;
}

const RETRY_DELAYS_MS = [500, 1500];

/** Replaces the "thinking…" message. The interaction token in the URL is the only credential needed. */
async function editOriginal(env: Env, i: Interaction, message: Message): Promise<void> {
  const base = env.DISCORD_API_BASE ?? 'https://discord.com/api/v10';
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${base}/webhooks/${i.application_id}/${i.token}/messages/@original`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (https://stalkchain.com, 0.1.0)' },
      body: JSON.stringify(message),
    });
    if (res.ok) return;
    // 404: a fast lookup can finish before Discord has stored our acknowledgement.
    const retryable = res.status === 404 || res.status === 429 || res.status >= 500;
    const delay = RETRY_DELAYS_MS[attempt];
    if (!retryable || delay === undefined) {
      console.error(`Discord refused the answer: ${res.status} ${(await res.text()).slice(0, 300)}`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

export async function handleInteraction(i: Interaction, env: Env, ctx: ExecutionContext, origin: string): Promise<Response> {
  if (i.type === 1) return Response.json({ type: PONG });
  const user = i.member?.user ?? i.user;
  const sub = i.data?.options?.[0];
  if (i.type !== 2 || i.data?.name !== 'stalkchain' || !sub || !user) return new Response('Unknown interaction', { status: 400 });

  const options: Options = Object.fromEntries((sub.options ?? []).map((o) => [o.name, o.value]));
  const userOwner: Owner = `user:${user.id}`;
  const guildOwner: Owner | undefined = i.guild_id ? `guild:${i.guild_id}` : undefined;
  // Someone who installed the app on their own account can use it in any server. The server's key
  // is only for servers that have the app installed themselves.
  const installedInGuild = Boolean(i.guild_id && i.authorizing_integration_owners?.['0'] === i.guild_id);
  const permissions = BigInt(i.member?.permissions ?? '0');
  const canManage = (permissions & (ADMINISTRATOR | MANAGE_GUILD)) !== 0n;

  const defer = (isPrivate: boolean, work: () => Promise<Message>): Response => {
    ctx.waitUntil(work().then((message) => editOriginal(env, i, message)));
    return thinking(isPrivate);
  };

  switch (sub.name) {
    case 'help':
      return reply(helpMessage(`${origin}/setup`));

    case 'connect': {
      const forServer = options.for === 'server';
      if (forServer && !guildOwner) return reply(errorMessage('Run this in the server you want to connect.'));
      if (forServer && !installedInGuild) {
        return reply(noticeMessage('StalkChain is not installed in this server yet. Someone with Manage Server can add it, then run this again.', [['Add StalkChain', installUrl(env)]]));
      }
      if (forServer && !canManage) return reply(errorMessage('Only people with the Manage Server permission can connect a key for the server. You can still use `/stalkchain connect for:me`.'));
      const url = await connectUrl(env, origin, forServer ? guildOwner! : userOwner, user.username);
      const who = forServer ? 'Everyone in this server can then run lookups with that key’s credits.' : 'Only your own lookups will use it, in any server or DM.';
      return reply(
        noticeMessage(`Open the page below and paste your StalkChain API key. ${who}\n\nThe link works for ${TICKET_MINUTES} minutes. Keep it to yourself, and never paste a key into Discord.`, [
          ['Connect API key', url],
          ['Get an API key', 'https://data.stalkchain.com/dashboard'],
        ]),
      );
    }

    case 'disconnect': {
      const forServer = options.for === 'server';
      if (forServer && !guildOwner) return reply(errorMessage('Run this in the server you want to disconnect.'));
      if (forServer && !canManage) return reply(errorMessage('Only people with the Manage Server permission can disconnect the server’s key.'));
      await deleteKey(env, forServer ? guildOwner! : userOwner);
      return reply(noticeMessage(`${forServer ? 'This server’s' : 'Your'} StalkChain key is deleted from this app. To revoke the key itself, use https://data.stalkchain.com/dashboard.`));
    }

    case 'status':
      return defer(true, async () => {
        const describe = async (owner: Owner, showDetails: boolean) => {
          const key = await loadKey(env, owner);
          if (!key) return 'not connected';
          if (!showDetails) return 'connected';
          const balance = await new StalkChain(key.apiKey, env.STALKCHAIN_BASE_URL).me().then(
            (me) => `${num(me.data?.credits)} credits left`,
            () => 'StalkChain did not accept it or could not be reached',
          );
          return `connected (${key.keyHint}), ${balance}`;
        };
        const lines = [`**Your key:** ${await describe(userOwner, true)}`];
        if (guildOwner && installedInGuild) lines.push(`**This server’s key:** ${await describe(guildOwner, canManage)}`);
        lines.push('', 'Your own key is used first, then the server’s.');
        return noticeMessage(lines.join('\n'));
      });
  }

  const lookup = parseLookup(sub.name, options);
  if (!lookup) return new Response('Unknown command', { status: 400 });
  if (lookup.type === 'invalid') return reply(errorMessage(lookup.message));

  const own = await loadKey(env, userOwner);
  const key = own ?? (guildOwner && installedInGuild ? await loadKey(env, guildOwner) : undefined);
  if (!key) return reply(notConnectedMessage(installedInGuild));

  return defer(options.private === true, async () => {
    try {
      return await runLookup(new StalkChain(key.apiKey, env.STALKCHAIN_BASE_URL), lookup);
    } catch (e) {
      console.warn(`${lookup.type} lookup failed: ${e}`);
      return lookupError(e, own ? 'your' : 'this server’s');
    }
  });
}
