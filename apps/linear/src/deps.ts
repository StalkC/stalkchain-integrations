import type { Env, FetchLike } from './env';
import { linearOps, type LinearOps } from './linear';
import { StalkChain } from './stalkchain';
import { Store } from './store';

/** Everything that touches the network, injectable for tests. */
export interface Deps {
  env: Env;
  store: Store;
  fetch: FetchLike;
  linear(accessToken: string): LinearOps;
  stalkchain(apiKey: string): StalkChain;
}

export function makeDeps(env: Env): Deps {
  const f: FetchLike = (i, init) => fetch(i, init);
  return {
    env,
    store: new Store(env),
    fetch: f,
    linear: linearOps,
    stalkchain: (key) => new StalkChain(key, f, env.STALKCHAIN_BASE_URL),
  };
}
