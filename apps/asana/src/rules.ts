import { AsanaApi, accessToken } from './asana';
import { type FetchResearch, NO_KEY_ERROR, cachedResearch, stalkchainFor } from './components';
import type { Env } from './env';
import { clip, formatUsd } from './format';
import { CORS_HEADERS, json } from './http';
import { fetchResearch, toComment, title } from './research';
import { EVM_CHAINS, type EvmChain, CHAIN_LABEL, detectInText, isEvmChain, parseInput, resourceUrl } from './resource';
import { describeError } from './stalkchain';
import { getJson, getStalkChainKey, putJson } from './store';

// Two Asana rule actions (https://developers.asana.com/docs/app-components-on-automations):
//   research: "Add StalkChain research to task" - comment with live data, optional widget attachment
//   alerts:   "Create tasks from StalkChain alerts" - one subtask per new alert from the live feed

export type RuleKind = 'research' | 'alerts';

export interface ResearchConfig {
  kind: 'research';
  target: string;
  evmChain: EvmChain;
  attachWidget: boolean;
  user: string;
  workspace?: string;
}

export interface AlertsConfig {
  kind: 'alerts';
  trader: string;
  token: string;
  alertType: string;
  minUsd?: number;
  maxPerRun: number;
  user: string;
  workspace?: string;
}

export type RuleConfig = ResearchConfig | AlertsConfig;

const ALERT_TYPES = ['any', 'buy', 'sell', 'thesis', 'whale', 'milestone', 'listing', 'perp'] as const;
const MAX_PER_RUN = ['3', '5', '10'] as const;

type FieldErrors = Record<string, string>;

function researchForm(env: Env, cfg: Partial<ResearchConfig>, errors: FieldErrors = {}) {
  return {
    template: 'form_metadata_v0',
    metadata: {
      title: 'Add StalkChain research to task',
      on_submit_callback: `${env.APP_ORIGIN}/rule/research/submit`,
      fields: [
        {
          type: 'static_text',
          id: 'intro',
          name: 'Posts a comment with price, holders, safety and tracked-trader data. Runs with your StalkChain API key.',
        },
        {
          type: 'single_line_text',
          id: 'target',
          name: 'Token or trader',
          placeholder: 'Empty = find a mint, 0x address or @handle in the task',
          width: 'full',
          ...(cfg.target ? { value: cfg.target } : {}),
          ...(errors.target ? { error: errors.target } : {}),
        },
        {
          type: 'dropdown',
          id: 'evm_chain',
          name: 'Chain for 0x addresses',
          width: 'half',
          value: cfg.evmChain ?? 'ethereum',
          options: EVM_CHAINS.map((c) => ({ id: c, label: CHAIN_LABEL[c] })),
        },
        {
          type: 'checkbox',
          id: 'options',
          name: 'Options',
          options: [{ id: 'attach_widget', label: 'Also attach a live StalkChain widget' }],
          ...(cfg.attachWidget ? { value: ['attach_widget'] } : {}),
        },
      ],
    },
  };
}

function alertsForm(env: Env, cfg: Partial<AlertsConfig>, errors: FieldErrors = {}) {
  const err = (id: string) => (errors[id] ? { error: errors[id] } : {});
  return {
    template: 'form_metadata_v0',
    metadata: {
      title: 'Create tasks from StalkChain alerts',
      on_submit_callback: `${env.APP_ORIGIN}/rule/alerts/submit`,
      fields: [
        {
          type: 'static_text',
          id: 'intro',
          name: 'Each run adds one subtask per new alert from the StalkChain live feed (buys, sells, theses, whales). Alerts are never added twice.',
        },
        {
          type: 'single_line_text',
          id: 'trader',
          name: 'Trader @handle',
          placeholder: 'Any trader',
          width: 'half',
          ...(cfg.trader ? { value: cfg.trader } : {}),
          ...err('trader'),
        },
        {
          type: 'single_line_text',
          id: 'token',
          name: 'Token address or symbol',
          placeholder: 'Any token',
          width: 'half',
          ...(cfg.token ? { value: cfg.token } : {}),
          ...err('token'),
        },
        {
          type: 'dropdown',
          id: 'alert_type',
          name: 'Alert type',
          width: 'half',
          value: cfg.alertType ?? 'any',
          options: ALERT_TYPES.map((t) => ({ id: t, label: t === 'any' ? 'Any type' : t[0]!.toUpperCase() + t.slice(1) })),
        },
        {
          type: 'single_line_text',
          id: 'min_usd',
          name: 'Minimum USD value',
          placeholder: 'e.g. 1000',
          width: 'half',
          ...(cfg.minUsd !== undefined ? { value: String(cfg.minUsd) } : {}),
          ...err('min_usd'),
        },
        {
          type: 'dropdown',
          id: 'max_per_run',
          name: 'Most subtasks per run',
          width: 'half',
          value: String(cfg.maxPerRun ?? 5),
          options: MAX_PER_RUN.map((n) => ({ id: n, label: n })),
        },
      ],
    },
  };
}

function configKeys(data: Record<string, unknown>, kind: RuleKind): string[] {
  const keys: string[] = [];
  if (typeof data.action === 'string' && data.action) keys.push(`rule:${data.action}`);
  // Fallback when Asana has not assigned the action id yet at submit time.
  if (typeof data.project === 'string' && typeof data.action_type === 'string') {
    keys.push(`rule:latest:${kind}:${data.project}:${data.action_type}`);
  }
  return keys;
}

async function loadConfig(env: Env, data: Record<string, unknown>, kind: RuleKind): Promise<RuleConfig | null> {
  for (const key of configKeys(data, kind)) {
    const cfg = await getJson<RuleConfig>(env, key);
    if (cfg && cfg.kind === kind) return cfg;
  }
  return null;
}

/** GET action metadata_url: the configuration form, prefilled when editing an existing action. */
export async function handleRuleMetadata(env: Env, kind: RuleKind, data: Record<string, unknown>): Promise<Response> {
  const existing = typeof data.action === 'string' && data.action ? await getJson<RuleConfig>(env, `rule:${data.action}`) : null;
  if (kind === 'research') return json(researchForm(env, existing?.kind === 'research' ? existing : {}));
  return json(alertsForm(env, existing?.kind === 'alerts' ? existing : {}));
}

/** POST on_change_callback: no watched fields today, so the form is returned unchanged. */
export function handleRuleChange(env: Env, kind: RuleKind): Response {
  return json(kind === 'research' ? researchForm(env, {}) : alertsForm(env, {}));
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** POST on_submit_callback: validate and store the configuration (200) or return the form with errors (400). */
export async function handleRuleSubmit(env: Env, kind: RuleKind, data: Record<string, unknown>): Promise<Response> {
  const values = (data.values ?? {}) as Record<string, unknown>;
  const user = str(data.user);
  const workspace = str(data.workspace) || undefined;
  const errors: FieldErrors = {};
  let cfg: RuleConfig;

  if (kind === 'research') {
    const chain = str(values.evm_chain);
    const evmChain: EvmChain = isEvmChain(chain) ? chain : 'ethereum';
    const target = str(values.target);
    if (target && !parseInput(target, env.APP_ORIGIN, evmChain)) {
      errors.target = 'Use a Solana mint, chain:0x… address or @handle, or leave it empty.';
    }
    const opts = Array.isArray(values.options) ? values.options : [];
    cfg = { kind, target, evmChain, attachWidget: opts.includes('attach_widget'), user, workspace };
    if (Object.keys(errors).length) return json(researchForm(env, cfg, errors), 400);
  } else {
    const trader = str(values.trader).replace(/^@/, '');
    const token = str(values.token);
    const minRaw = str(values.min_usd).replace(/[$,]/g, '');
    const minUsd = minRaw ? Number(minRaw) : undefined;
    if (minUsd !== undefined && (!Number.isFinite(minUsd) || minUsd < 0)) errors.min_usd = 'Enter a positive number.';
    if (trader && !/^[A-Za-z0-9_.]{2,40}$/.test(trader)) errors.trader = 'Enter a handle like @ansem.';
    const alertType = (ALERT_TYPES as readonly string[]).includes(str(values.alert_type)) ? str(values.alert_type) : 'any';
    const max = Number(str(values.max_per_run)) || 5;
    cfg = { kind, trader, token, alertType, minUsd, maxPerRun: Math.min(Math.max(max, 1), 10), user, workspace };
    if (Object.keys(errors).length) return json(alertsForm(env, cfg, errors), 400);
  }

  if (!user) return json({ error: 'Missing user.' }, 400);
  if (!(await getStalkChainKey(env, user, workspace))) {
    const formErr = { [kind === 'research' ? 'target' : 'trader']: NO_KEY_ERROR };
    return json(kind === 'research' ? researchForm(env, cfg as ResearchConfig, formErr) : alertsForm(env, cfg as AlertsConfig, formErr), 400);
  }
  for (const key of configKeys(data, kind)) await putJson(env, key, cfg);
  return new Response(null, { status: 200, headers: CORS_HEADERS });
}

export interface RunDeps {
  research?: FetchResearch;
}

/** POST run_action_url: idempotent per `idempotency_key`. */
export async function handleRunAction(env: Env, kind: RuleKind, data: Record<string, unknown>, deps: RunDeps = {}): Promise<Response> {
  const idem = str(data.idempotency_key);
  if (!idem) return json({ error: 'Missing idempotency_key.' }, 400);
  const idemKey = `idem:${idem}`;
  const previous = await getJson<{ status: number; body: unknown }>(env, idemKey);
  if (previous) return json(previous.body, previous.status);

  const result = await runAction(env, kind, data, deps);
  // Only remember final answers; a transient failure may be retried by Asana.
  if (result.status === 200) await putJson(env, idemKey, result, 86_400);
  return json(result.body, result.status);
}

type RunResult = { status: number; body: unknown };

async function runAction(env: Env, kind: RuleKind, data: Record<string, unknown>, deps: RunDeps): Promise<RunResult> {
  const cfg = await loadConfig(env, data, kind);
  if (!cfg) return { status: 400, body: { error: 'This StalkChain rule is not configured. Edit the rule and save it again.' } };
  const taskGid = str(data.target_object);
  if (!taskGid) return { status: 400, body: { error: 'Missing target task.' } };
  const apiKey = await getStalkChainKey(env, cfg.user, cfg.workspace);
  if (!apiKey) return { status: 400, body: { error: NO_KEY_ERROR } };
  const token = await accessToken(env, cfg.user);
  if (!token) return { status: 401, body: { error: 'Reconnect StalkChain to Asana: the Asana authorization expired.' } };
  const asana = new AsanaApi(token);

  try {
    return kind === 'research'
      ? await runResearch(env, cfg as ResearchConfig, apiKey, asana, taskGid, deps)
      : await runAlerts(env, cfg as AlertsConfig, apiKey, asana, taskGid, str(data.action));
  } catch (err) {
    return { status: 400, body: { error: describeError(err) } };
  }
}

async function runResearch(env: Env, cfg: ResearchConfig, apiKey: string, asana: AsanaApi, taskGid: string, deps: RunDeps): Promise<RunResult> {
  let r = cfg.target ? parseInput(cfg.target, env.APP_ORIGIN, cfg.evmChain) : null;
  if (!r) {
    const task = await asana.getTask(taskGid);
    r = detectInText(`${task.name ?? ''}\n${task.notes ?? ''}`, env.APP_ORIGIN, cfg.evmChain);
  }
  if (!r) return { status: 400, body: { error: 'No token address or trader @handle found in this task.' } };

  const research = await cachedResearch(env, apiKey, r, deps.research ?? fetchResearch);
  await asana.addComment(taskGid, toComment(research));
  if (cfg.attachWidget) await asana.attachUrl(taskGid, resourceUrl(env.APP_ORIGIN, r), title(research));
  return { status: 200, body: { action_result: 'ok' } };
}

interface Alert {
  eventId?: string;
  alertType?: string;
  trader?: string;
  token?: string;
  tokenAddress?: string;
  chain?: string;
  usdValue?: number;
  text?: string;
  ts?: string | number;
}

export function extractAlerts(payload: unknown): Alert[] {
  if (Array.isArray(payload)) return payload as Alert[];
  const p = payload as Record<string, unknown> | null;
  for (const k of ['alerts', 'items', 'results']) if (p && Array.isArray(p[k])) return p[k] as Alert[];
  return [];
}

export function alertTitle(a: Alert): string {
  const type = (a.alertType ?? 'alert').toUpperCase();
  const who = a.trader ? `@${a.trader.replace(/^@/, '')}` : 'StalkChain';
  const what = a.token ? ` ${a.token}` : '';
  const usd = typeof a.usdValue === 'number' ? ` (${formatUsd(a.usdValue)})` : '';
  return clip(`${type}: ${who}${what}${usd}`, 200);
}

async function runAlerts(env: Env, cfg: AlertsConfig, apiKey: string, asana: AsanaApi, taskGid: string, actionId: string): Promise<RunResult> {
  const args: Record<string, unknown> = { limit: 50 };
  if (cfg.alertType !== 'any') args.type = cfg.alertType;
  if (cfg.trader) args.trader = cfg.trader;
  if (cfg.token) args.tokenAddress = cfg.token;
  if (cfg.minUsd !== undefined) args.minUsd = cfg.minUsd;
  const alerts = extractAlerts(await stalkchainFor(env, apiKey).call('stalkchain_fomo_alerts', args));

  const scope = actionId || `${cfg.user}:${taskGid}`;
  const created: { resource_name: string; resource_url: string }[] = [];
  for (const a of alerts) {
    if (created.length >= cfg.maxPerRun) break;
    const id = a.eventId ?? `${a.alertType}:${a.trader}:${a.tokenAddress}:${a.ts}`;
    const seenKey = `seen:${scope}:${id}`;
    if (await env.STORE.get(seenKey)) continue;
    const name = alertTitle(a);
    const notes = [a.text, a.tokenAddress ? `Token: ${a.tokenAddress}${a.chain ? ` (${a.chain})` : ''}` : '', a.ts ? `Time: ${a.ts}` : '', 'Source: StalkChain live feed (data.stalkchain.com)']
      .filter(Boolean)
      .join('\n');
    const sub = await asana.createSubtask(taskGid, name, notes);
    await env.STORE.put(seenKey, '1', { expirationTtl: 30 * 86_400 });
    created.push({ resource_name: name, resource_url: sub.permalink_url ?? `https://app.asana.com/0/0/${sub.gid}` });
  }
  return {
    status: 200,
    body: created.length ? { action_result: 'resources_created', resources_created: created } : { action_result: 'ok' },
  };
}
