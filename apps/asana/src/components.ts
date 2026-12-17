import type { Env } from './env';
import { errorJson, json } from './http';
import { type Research, fetchResearch, toWidget } from './research';
import {
  CHAIN_LABEL,
  EVM_CHAINS,
  type Resource,
  cacheKey,
  parseInput,
  resourceName,
  resourceUrl,
  shortAddress,
} from './resource';
import { StalkChain, describeError } from './stalkchain';
import { getJson, getStalkChainKey, putJson } from './store';

export const ICON_URL = 'https://stalkchain.com/favicon-32x32.png';
const CACHE_TTL_SECONDS = 300;
export const NO_KEY_ERROR =
  'Connect StalkChain first: open the StalkChain app in this project and paste your API key from data.stalkchain.com/dashboard.';
const BAD_INPUT_ERROR = 'Enter a Solana mint, a chain:0x… address (e.g. base:0x…) or a trader @handle.';

export type FetchResearch = (client: StalkChain, r: Resource) => Promise<Research>;

export function stalkchainFor(env: Env, apiKey: string): StalkChain {
  return new StalkChain(apiKey, env.STALKCHAIN_BASE_URL);
}

/** Research for a resource, cached 5 minutes so reopening a task does not spend credits again. */
export async function cachedResearch(env: Env, apiKey: string, r: Resource, run: FetchResearch = fetchResearch): Promise<Research> {
  const key = `cache:${cacheKey(r)}`;
  const hit = await getJson<Research>(env, key);
  if (hit) return hit;
  const fresh = await run(stalkchainFor(env, apiKey), r);
  await putJson(env, key, fresh, CACHE_TTL_SECONDS);
  return fresh;
}

/** Typeahead items for the lookup and the modal form (no StalkChain call: free and instant). */
export function typeaheadItems(query: string, origin: string) {
  const q = query.trim();
  if (!q) return { header: 'Paste a token address or a trader @handle', items: [] };
  if (/^0x[0-9a-fA-F]{40}$/.test(q)) {
    return {
      header: 'Pick the chain',
      items: EVM_CHAINS.map((chain) => ({
        title: `${CHAIN_LABEL[chain]} token ${shortAddress(q)}`,
        subtitle: 'Price, market cap and tracked-trader holders',
        value: `${chain}:${q}`,
        icon_url: ICON_URL,
      })),
    };
  }
  const r = parseInput(q, origin);
  if (!r) return { header: BAD_INPUT_ERROR, items: [] };
  const value = r.kind === 'token' ? (r.chain === 'solana' ? r.address : `${r.chain}:${r.address}`) : `@${r.handle}`;
  return {
    items: [
      {
        title: resourceName(r),
        subtitle: r.kind === 'token' ? 'Price, holders, safety and tracked-trader holders' : 'Trader PnL, win rate and wallets',
        value,
        icon_url: ICON_URL,
      },
    ],
  };
}

export function handleTypeahead(env: Env, data: Record<string, unknown>): Response {
  return json(typeaheadItems(typeof data.query === 'string' ? data.query : '', env.APP_ORIGIN));
}

/** Lookup: POST resource_attach_url. Body `query` is the user's input or the chosen typeahead value. */
export async function handleLookupAttach(env: Env, data: Record<string, unknown>): Promise<Response> {
  const r = parseInput(typeof data.query === 'string' ? data.query : '', env.APP_ORIGIN);
  if (!r) return json({ error: BAD_INPUT_ERROR }, 400);
  if (!(await getStalkChainKey(env, data.user, data.workspace))) return json({ error: NO_KEY_ERROR }, 400);
  return json({ resource_name: resourceName(r), resource_url: resourceUrl(env.APP_ORIGIN, r) });
}

/** Widget: GET widget_metadata_url with resource_url, workspace, task, user, attachment, expires_at. */
export async function handleWidget(env: Env, data: Record<string, unknown>, run?: FetchResearch): Promise<Response> {
  const url = typeof data.resource_url === 'string' ? data.resource_url : '';
  const r = parseInput(url, env.APP_ORIGIN);
  if (!r) return errorJson('This attachment is not a StalkChain resource.', 400);
  const apiKey = await getStalkChainKey(env, data.user, data.workspace);
  if (!apiKey) return errorJson(NO_KEY_ERROR, 400);
  try {
    return json(toWidget(await cachedResearch(env, apiKey, r, run), ICON_URL));
  } catch (err) {
    return errorJson(describeError(err), 400);
  }
}

function formMetadata(env: Env, opts: { value?: unknown; error?: string } = {}) {
  return {
    template: 'form_metadata_v0',
    metadata: {
      title: 'Attach StalkChain research',
      on_submit_callback: `${env.APP_ORIGIN}/form/submit`,
      fields: [
        {
          type: 'static_text',
          id: 'intro',
          name: 'Attach a token or tracked trader. The task then shows a live StalkChain widget: price, holders, safety and smart-money data.',
        },
        {
          type: 'typeahead',
          id: 'target',
          name: 'Token address or trader @handle',
          is_required: true,
          placeholder: 'DezXAZ8z…, base:0x… or @handle',
          typeahead_url: `${env.APP_ORIGIN}/lookup/typeahead`,
          width: 'full',
          ...(opts.value !== undefined ? { value: opts.value } : {}),
          ...(opts.error ? { error: opts.error } : {}),
        },
      ],
    },
  };
}

/** Modal form: GET form_metadata_url. */
export function handleFormMetadata(env: Env): Response {
  return json(formMetadata(env));
}

function typeaheadValue(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && typeof (v as { value?: unknown }).value === 'string') return (v as { value: string }).value;
  return '';
}

/** Modal form: POST on_submit_callback -> attached resource, or 400 with the form and a field error. */
export async function handleFormSubmit(env: Env, data: Record<string, unknown>): Promise<Response> {
  const values = (data.values ?? {}) as Record<string, unknown>;
  const raw = values.target;
  const r = parseInput(typeaheadValue(raw), env.APP_ORIGIN);
  if (!r) return json(formMetadata(env, { value: raw, error: BAD_INPUT_ERROR }), 400);
  if (!(await getStalkChainKey(env, data.user, data.workspace))) {
    return json(formMetadata(env, { value: raw, error: NO_KEY_ERROR }), 400);
  }
  return json({ resource_name: resourceName(r), resource_url: resourceUrl(env.APP_ORIGIN, r) });
}
