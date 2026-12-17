// schema.json is pasted into the Sentry integration's "Schema" field. Validate it the way Sentry does:
// fixtures/sentry-ui-schema.json is SCHEMA from getsentry/sentry src/sentry/sentry_apps/api/parsers/schema.py
// (commit f398fed66ecd56cb9748c5b9e2cfad983f921b6f), plus the extra checks that file runs in Python.

import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { handle } from '../src/index';
import { INSTALL, makeCtx, makeEnv, mockFetch, signedRequest } from './helpers';

const schema = JSON.parse(readFileSync(new URL('../schema.json', import.meta.url), 'utf8'));
const sentrySchema = JSON.parse(readFileSync(new URL('./fixtures/sentry-ui-schema.json', import.meta.url), 'utf8'));

type Field = { type: string; default?: string; uri?: string };
type Element = { type: string; settings?: { uri: string; required_fields: Field[]; optional_fields?: Field[] }; create?: { uri: string; required_fields: Field[]; optional_fields?: Field[] }; link?: { uri: string; required_fields: Field[]; optional_fields?: Field[] } };

describe('schema.json (Sentry UI components)', () => {
  it('passes Sentry’s JSON schema, element by element', () => {
    const ajv = new Ajv({ strict: false, validateFormats: false, allErrors: true });
    const component = { ...sentrySchema, properties: sentrySchema.definitions };
    delete component.required;
    const validateComponent = ajv.compile(component);
    for (const el of schema.elements as Element[]) {
      const ok = validateComponent({ [el.type]: el });
      expect(ok, JSON.stringify(validateComponent.errors)).toBe(true);
    }
    expect(ajv.validate(sentrySchema, schema), JSON.stringify(ajv.errors)).toBe(true);
  });

  it('passes Sentry’s extra checks: known element types, one of each, text defaults', () => {
    const types = (schema.elements as Element[]).map((e) => e.type);
    for (const t of types) expect(['issue-link', 'alert-rule-action', 'issue-media', 'stacktrace-link']).toContain(t);
    expect(new Set(types).size).toBe(types.length);
    for (const el of schema.elements as Element[]) {
      const blocks = el.type === 'alert-rule-action' ? [el.settings!] : [el.create!, el.link!];
      for (const b of blocks) {
        for (const f of [...b.required_fields, ...(b.optional_fields ?? [])]) {
          if ((f.type === 'text' || f.type === 'textarea') && f.default) expect(['issue.title', 'issue.description']).toContain(f.default);
        }
      }
    }
  });

  it('every uri in the schema is served by the worker (signed with Sentry-App-Signature)', async () => {
    const uris = (schema.elements as Element[]).flatMap((el) => (el.type === 'alert-rule-action' ? [el.settings!.uri] : [el.create!.uri, el.link!.uri]));
    expect(uris).toEqual(['/sentry/alert-action', '/sentry/issue-link/create', '/sentry/issue-link/link']);
    for (const uri of uris) {
      const res = await handle(signedRequest(uri, { installationId: INSTALL, fields: {} }, 'sentry-app-signature'), makeEnv(), makeCtx().ctx, { fetch: mockFetch([]).fetch, now: () => 0 });
      // Unknown installation: the handler ran and answered with a message, not a 404 route miss.
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ message: 'Unknown StalkChain installation. Reinstall the integration.' });
    }
  });
});
