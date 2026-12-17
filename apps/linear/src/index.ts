import { handle } from './app';
import { makeDeps } from './deps';
import type { Env } from './env';
import { pollOrg } from './sync';

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handle(req, makeDeps(env), ctx);
  },

  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    const deps = makeDeps(env);
    for (const orgId of await deps.store.listOrgIds()) {
      const org = await deps.store.getOrg(orgId);
      if (!org) continue;
      try {
        const created = await pollOrg(deps, org);
        if (created) console.log('created issues', orgId, created);
      } catch (err) {
        // One workspace's bad key or outage must not stop the others; it is retried next tick.
        console.error('poll failed', orgId, err);
      }
    }
  },
} satisfies ExportedHandler<Env>;
