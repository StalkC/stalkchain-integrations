// Contract check against the repo's OpenAPI spec: every tool the extension calls must exist, take the
// arguments we send, and cost what the fallback estimate assumes.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OUTPUTS, SOURCES } from '../frontend/core/outputs';

const spec = JSON.parse(readFileSync(new URL('../../../openapi/openapi.json', import.meta.url), 'utf8'));

describe('openapi contract', () => {
  for (const source of Object.values(SOURCES)) {
    it(`${source.tool} exists, accepts our args and matches its list price`, () => {
      const op = spec.paths[`/api/v1/tools/${source.tool}`]?.post;
      expect(op, source.tool).toBeDefined();
      const schema = op.requestBody.content['application/json'].schema;
      const args = source.args(['So11111111111111111111111111111111111111112']);
      for (const req of schema.required ?? []) expect(args).toHaveProperty(req);
      for (const key of Object.keys(args)) expect(Object.keys(schema.properties)).toContain(key);
      // wallet_pnl lists 500 (with holdings); we send includeHoldings:false, priced at 250 in x-cost-note.
      if (source.id === 'walletPnl') expect(op['x-cost-note']).toMatch(/250 with includeHoldings=false/);
      else if (source.id === 'portfolio') expect(op['x-cost-note']).toMatch(/all 7 costs 500/);
      else expect(op['x-credits']).toBe(source.fallbackCredits);
    });
  }

  it('never calls trading or agent tools', () => {
    for (const s of Object.values(SOURCES)) expect(s.tool).not.toMatch(/agent|order|buy|sell/);
  });

  it('has unique output ids', () => {
    expect(new Set(OUTPUTS.map((o) => o.id)).size).toBe(OUTPUTS.length);
  });
});
