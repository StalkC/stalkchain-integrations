import { afterEach, describe, expect, it, vi } from 'vitest';
import { LABEL_NAME, linearOps } from '../src/linear';

afterEach(() => vi.unstubAllGlobals());

/** Runs the real @linear/sdk client against a mocked fetch to check the GraphQL it sends. */
function stubGraphql(respond: (query: string, variables: Record<string, unknown>) => unknown) {
  const sent: { query: string; variables: Record<string, unknown>; auth: string | null; url: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const auth = new Headers(init?.headers).get('authorization');
      sent.push({ query: body.query, variables: body.variables ?? {}, auth, url: String(url) });
      return Response.json({ data: respond(body.query, body.variables ?? {}) });
    }),
  );
  return sent;
}

describe('linearOps (real @linear/sdk)', () => {
  it('creates an issue with team, label and Bearer access token', async () => {
    const sent = stubGraphql(() => ({ issueCreate: { success: true, lastSyncId: 1, issue: { id: 'iss-1' } } }));
    const out = await linearOps('lin_oauth_token').createIssue({ teamId: 't1', title: 'T', description: 'D', labelIds: ['l1'] });
    expect(out).toEqual({ id: 'iss-1' });
    expect(sent[0]!.url).toBe('https://api.linear.app/graphql');
    expect(sent[0]!.auth).toBe('Bearer lin_oauth_token');
    expect(sent[0]!.query).toContain('issueCreate');
    expect(sent[0]!.variables).toEqual({ input: { teamId: 't1', title: 'T', description: 'D', labelIds: ['l1'] } });
  });

  it('reuses an existing StalkChain label, or creates one on the team', async () => {
    let sent = stubGraphql(() => ({ issueLabels: { nodes: [{ id: 'lab-ws', name: 'StalkChain', color: '#000', createdAt: '', updatedAt: '' }], pageInfo: { hasNextPage: false, hasPreviousPage: false } } }));
    expect(await linearOps('t').ensureLabel('team-1')).toBe('lab-ws');
    expect(sent[0]!.variables).toMatchObject({ filter: { name: { eqIgnoreCase: LABEL_NAME } } });

    sent = stubGraphql((q) =>
      q.includes('issueLabelCreate')
        ? { issueLabelCreate: { success: true, lastSyncId: 1, issueLabel: { id: 'lab-new' } } }
        : { issueLabels: { nodes: [{ id: 'other', name: 'StalkChain', color: '#000', createdAt: '', updatedAt: '', team: { id: 'team-9' } }], pageInfo: { hasNextPage: false, hasPreviousPage: false } } },
    );
    expect(await linearOps('t').ensureLabel('team-1')).toBe('lab-new');
    expect(sent[1]!.variables).toMatchObject({ input: { name: 'StalkChain', teamId: 'team-1' } });
  });

  it('creates comments and attachments', async () => {
    const sent = stubGraphql((q) =>
      q.includes('commentCreate')
        ? { commentCreate: { success: true, lastSyncId: 1, comment: { id: 'c' } } }
        : { attachmentCreate: { success: true, lastSyncId: 1, attachment: { id: 'a' } } },
    );
    const ops = linearOps('t');
    await ops.createComment('iss-1', 'hello');
    await ops.createAttachment({ issueId: 'iss-1', title: 'StalkChain: $X', url: 'https://solscan.io/token/abc', metadata: { a: 1 } });
    expect(sent[0]!.variables).toEqual({ input: { issueId: 'iss-1', body: 'hello' } });
    expect(sent[1]!.variables).toMatchObject({ input: { issueId: 'iss-1', url: 'https://solscan.io/token/abc' } });
  });
});
