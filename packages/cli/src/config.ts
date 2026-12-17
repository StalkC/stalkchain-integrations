import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface Config {
  apiKey?: string;
  baseUrl?: string;
}

export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config');
  return join(base, 'stalkchain', 'config.json');
}

export async function readConfig(path: string): Promise<Config> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as Config;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`Could not read ${path}: ${(err as Error).message}`);
  }
}

export async function writeConfig(path: string, config: Config): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  // writeFile's mode only applies on create; tighten an existing file too.
  await chmod(path, 0o600);
}

/** STALKCHAIN_API_KEY wins over the stored key, so CI can override a local login. */
export function resolveApiKey(env: NodeJS.ProcessEnv, config: Config): string | undefined {
  return env.STALKCHAIN_API_KEY || config.apiKey || undefined;
}
