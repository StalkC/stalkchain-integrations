import { LinearClient } from '@linear/sdk';

export interface CreatedIssue {
  id: string;
}

/** The Linear calls this app makes, behind an interface so handlers can be tested without the network. */
export interface LinearOps {
  viewer(): Promise<{ id: string; orgId: string; orgName: string }>;
  teams(): Promise<{ id: string; name: string; key: string }[]>;
  /** Find or create the "StalkChain" label (workspace label, or one on this team). */
  ensureLabel(teamId: string): Promise<string>;
  createIssue(input: { teamId: string; title: string; description: string; labelIds: string[] }): Promise<CreatedIssue>;
  createComment(issueId: string, body: string): Promise<void>;
  createAttachment(input: {
    issueId: string;
    title: string;
    subtitle?: string;
    url: string;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
}

export const LABEL_NAME = 'StalkChain';
export const LABEL_COLOR = '#2b5ce6';

export function linearOps(accessToken: string): LinearOps {
  const client = new LinearClient({ accessToken });
  return {
    async viewer() {
      const [me, org] = await Promise.all([client.viewer, client.organization]);
      return { id: me.id, orgId: org.id, orgName: org.name };
    },
    async teams() {
      const conn = await client.teams({ first: 100 });
      return conn.nodes.map((t) => ({ id: t.id, name: t.name, key: t.key }));
    },
    async ensureLabel(teamId) {
      const found = await client.issueLabels({ filter: { name: { eqIgnoreCase: LABEL_NAME } }, first: 50 });
      const usable = found.nodes.find((l) => !l.teamId || l.teamId === teamId);
      if (usable) return usable.id;
      const created = await client.createIssueLabel({ name: LABEL_NAME, color: LABEL_COLOR, teamId });
      if (!created.success || !created.issueLabelId) throw new Error('Linear did not create the StalkChain label');
      return created.issueLabelId;
    },
    async createIssue(input) {
      const res = await client.createIssue(input);
      if (!res.success || !res.issueId) throw new Error('Linear did not create the issue');
      return { id: res.issueId };
    },
    async createComment(issueId, body) {
      const res = await client.createComment({ issueId, body });
      if (!res.success) throw new Error('Linear did not create the comment');
    },
    async createAttachment(input) {
      const res = await client.createAttachment(input);
      if (!res.success) throw new Error('Linear did not create the attachment');
    },
  };
}
