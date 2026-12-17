import { createInterface } from 'node:readline/promises';
import { configPath, readConfig, resolveApiKey, writeConfig } from './config.js';
import { StalkChain, StalkChainError, type ToolSummary } from './sdk.js';

export const VERSION = '0.1.0';

const HELP = `stalkchain ${VERSION} - StalkChain on-chain research from your terminal (https://stalkchain.com)

Usage:
  stalkchain login [--key sc_...]          Save your API key (get one at https://data.stalkchain.com/dashboard)
  stalkchain me                            Balance, calls left and usage of your key
  stalkchain tools [--search <query>]      List tools (search is free and needs no key)
  stalkchain call <tool> [--json '{...}'] [key=value ...]
                                           Run any tool, e.g. stalkchain call stalkchain_token_info chain=solana address=...
  stalkchain token <mint>                  Solana token safety: holders, LP burn, authorities, snipers, risk
  stalkchain wallet <address> [--chains solana,base]
                                           Holdings and USD value of any EVM or Solana wallet
  stalkchain leaderboard [--window 7d] [--limit 20]
                                           Top traders by PnL (24h | 7d | 30d | all)

Options:
  --max-credits <n>       Refuse a call estimated above n credits
  --idempotency-key <k>   Retry safely without being charged twice
  --compact               Print JSON on one line
  -h, --help              Show this help
  -v, --version           Show the version

Environment:
  STALKCHAIN_API_KEY      Overrides the key saved by "stalkchain login"
  STALKCHAIN_BASE_URL     Defaults to https://data.stalkchain.com

Docs: https://data.stalkchain.com/docs  Support: support@stalkchain.com`;

export interface CliIO {
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  env: NodeJS.ProcessEnv;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Reads a secret from the terminal; injectable for tests. */
  prompt?: (question: string) => Promise<string>;
}

interface Parsed {
  positional: string[];
  flags: Record<string, string | true>;
}

const BOOLEAN_FLAGS = new Set(['help', 'version', 'compact', 'no-verify']);

export function parseArgs(argv: string[]): Parsed {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') flags.help = true;
    else if (a === '-v') flags.version = true;
    else if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > -1) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else {
        const name = a.slice(2);
        const next = argv[i + 1];
        if (BOOLEAN_FLAGS.has(name) || next === undefined || next.startsWith('--')) flags[name] = true;
        else flags[name] = argv[++i];
      }
    } else positional.push(a);
  }
  return { positional, flags };
}

/** key=value pairs; values are parsed as JSON when they look like JSON (numbers, booleans, arrays). */
export function parseKeyValues(pairs: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq < 1) throw new UsageError(`Expected key=value, got "${pair}"`);
    const key = pair.slice(0, eq);
    const raw = pair.slice(eq + 1);
    let value: unknown = raw;
    if (/^(-?\d+(\.\d+)?|true|false|null)$/.test(raw) || /^[[{"]/.test(raw)) {
      try {
        value = JSON.parse(raw);
      } catch {
        value = raw;
      }
    }
    out[key] = value;
  }
  return out;
}

class UsageError extends Error {}

function str(flag: string | true | undefined, name: string): string | undefined {
  if (flag === undefined) return undefined;
  if (flag === true) throw new UsageError(`--${name} needs a value`);
  return flag;
}

async function defaultPrompt(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

export async function run(argv: string[], io: CliIO): Promise<number> {
  const { positional, flags } = parseArgs(argv);
  const [command, ...rest] = positional;
  const print = (v: unknown) =>
    io.stdout(typeof v === 'string' ? v : JSON.stringify(v, null, flags.compact ? undefined : 2));

  if (flags.version) {
    io.stdout(VERSION);
    return 0;
  }
  if (flags.help || !command || command === 'help') {
    io.stdout(HELP);
    return command || flags.help ? 0 : 1;
  }

  const path = configPath(io.env);
  try {
    const config = await readConfig(path);
    const baseUrl = io.env.STALKCHAIN_BASE_URL || config.baseUrl;
    const client = (apiKey: string | undefined) =>
      new StalkChain({ apiKey, baseUrl, fetch: io.fetch, userAgent: `stalkchain-cli/${VERSION}` });
    const requireKey = () => {
      const key = resolveApiKey(io.env, config);
      if (!key) {
        throw new UsageError(
          'No API key. Run "stalkchain login" or set STALKCHAIN_API_KEY (create a key at https://data.stalkchain.com/dashboard).',
        );
      }
      return client(key);
    };
    const callOpts = () => {
      const max = str(flags['max-credits'], 'max-credits');
      if (max !== undefined && !/^\d+$/.test(max)) throw new UsageError('--max-credits must be a whole number');
      return { maxCredits: max === undefined ? undefined : Number(max), idempotencyKey: str(flags['idempotency-key'], 'idempotency-key') };
    };

    switch (command) {
      case 'login': {
        let key = str(flags.key, 'key') ?? io.env.STALKCHAIN_API_KEY;
        if (!key) key = await (io.prompt ?? defaultPrompt)('StalkChain API key (sc_...): ');
        key = key.trim();
        if (!key) throw new UsageError('No key entered.');
        if (!flags['no-verify']) await client(key).me();
        await writeConfig(path, { ...config, apiKey: key });
        io.stderr(`Saved API key to ${path}`);
        return 0;
      }
      case 'logout': {
        const { apiKey: _removed, ...restConfig } = config;
        await writeConfig(path, restConfig);
        io.stderr(`Removed API key from ${path}`);
        return 0;
      }
      case 'me':
        print(await requireKey().me());
        return 0;
      case 'tools': {
        const q = str(flags.search, 'search');
        if (q) {
          print(await client(resolveApiKey(io.env, config)).searchCatalog(q));
          return 0;
        }
        const tools = await requireKey().listTools();
        if (flags.json) print(tools);
        else print(tools.map((t: ToolSummary) => `${t.name}${t.description ? `  ${firstLine(t.description)}` : ''}`).join('\n'));
        return 0;
      }
      case 'call': {
        const [tool, ...pairs] = rest;
        if (!tool) throw new UsageError('Usage: stalkchain call <tool> [--json \'{...}\'] [key=value ...]');
        const json = str(flags.json, 'json');
        let args: Record<string, unknown> = {};
        if (json) {
          try {
            args = JSON.parse(json) as Record<string, unknown>;
          } catch (err) {
            throw new UsageError(`--json is not valid JSON: ${(err as Error).message}`);
          }
          if (typeof args !== 'object' || args === null || Array.isArray(args)) throw new UsageError('--json must be a JSON object');
        }
        args = { ...args, ...parseKeyValues(pairs) };
        print(await requireKey().call(tool, args, callOpts()));
        return 0;
      }
      case 'token': {
        const [mint] = rest;
        if (!mint) throw new UsageError('Usage: stalkchain token <solana-mint>');
        print(await requireKey().call('stalkchain_token_onchain', { token: mint }, callOpts()));
        return 0;
      }
      case 'wallet': {
        const [wallet] = rest;
        if (!wallet) throw new UsageError('Usage: stalkchain wallet <address> [--chains solana,base]');
        const chains = str(flags.chains, 'chains');
        const args: Record<string, unknown> = { wallet };
        if (chains) args.chains = chains.split(',').map((c) => c.trim()).filter(Boolean);
        print(await requireKey().call('stalkchain_wallet_portfolio', args, callOpts()));
        return 0;
      }
      case 'leaderboard': {
        const window = str(flags.window, 'window') ?? '7d';
        if (!['24h', '7d', '30d', 'all'].includes(window)) throw new UsageError('--window must be 24h, 7d, 30d or all');
        const args: Record<string, unknown> = { window };
        const limit = str(flags.limit, 'limit');
        if (limit) args.limit = Number(limit);
        print(await requireKey().call('stalkchain_fomo_leaderboard', args, callOpts()));
        return 0;
      }
      default:
        throw new UsageError(`Unknown command "${command}". Run "stalkchain --help".`);
    }
  } catch (err) {
    if (err instanceof UsageError) {
      io.stderr(`Error: ${err.message}`);
      return 2;
    }
    if (err instanceof StalkChainError) {
      io.stderr(`Error ${err.status} (${err.code}): ${err.message}`);
      for (const step of err.nextSteps) io.stderr(`  - ${step}`);
      return 1;
    }
    io.stderr(`Error: ${(err as Error).message}`);
    return 1;
  }
}

function firstLine(s: string): string {
  const line = s.split('\n')[0];
  return line.length > 100 ? `${line.slice(0, 97)}...` : line;
}

export function main(argv: string[]): Promise<number> {
  return run(argv, {
    stdout: (s) => process.stdout.write(`${s}\n`),
    stderr: (s) => process.stderr.write(`${s}\n`),
    env: process.env,
  });
}
