// Workers KV layout. One record per Sentry installation; everything else expires on its own.
//
//   inst:<installationId>                      Installation (Sentry tokens, encrypted StalkChain key, settings)
//   cache:<installationId>:<tool>:<argsHash>   a StalkChain answer, 15 minutes
//   noted:<installationId>:<issueId>           issue already enriched, 24 hours (webhook retries, repeat alerts)
//   report:<reportId>                          a rendered report for the issue-link page, 30 days

import type { Report } from './enrich';

export interface Settings {
  /** Enrich every new issue (issue.created webhook) without an alert rule. */
  autoEnrich: boolean;
  /** Add the deployer's launch history to token checks. */
  deployer: boolean;
  /** Check wallet age and funding. */
  wallets: boolean;
  /** Scan exception messages for bare addresses. */
  scanMessages: boolean;
  /** Extra tag/context keys: `order.mint=token, buyer=wallet`. */
  extraKeys: string;
  /** Most addresses checked per issue. */
  maxAddresses: number;
}

export const DEFAULT_SETTINGS: Settings = {
  autoEnrich: true,
  deployer: false,
  wallets: true,
  scanMessages: false,
  extraKeys: '',
  maxAddresses: 3,
};

export interface Installation {
  uuid: string;
  orgSlug: string;
  /** Region API origin, e.g. https://sentry.io or https://de.sentry.io. */
  apiBase: string;
  token: string;
  refreshToken: string;
  expiresAt: string;
  /** AES-GCM sealed StalkChain API key; null until setup is finished. */
  stalkchainKey: string | null;
  /** SHA-256 of the settings link secret. */
  manageTokenHash: string;
  settings: Settings;
  createdAt: string;
}

export class Store {
  constructor(private readonly kv: KVNamespace) {}

  async getInstallation(uuid: string): Promise<Installation | null> {
    const rec = await this.kv.get<Installation>(`inst:${uuid}`, 'json');
    return rec ? { ...rec, settings: { ...DEFAULT_SETTINGS, ...rec.settings } } : null;
  }

  putInstallation(inst: Installation): Promise<void> {
    return this.kv.put(`inst:${inst.uuid}`, JSON.stringify(inst));
  }

  /** Uninstall: the installation record holds every secret; cached answers and marks expire. */
  deleteInstallation(uuid: string): Promise<void> {
    return this.kv.delete(`inst:${uuid}`);
  }

  async getCached<T>(key: string): Promise<T | null> {
    return this.kv.get<T>(`cache:${key}`, 'json');
  }

  putCached(key: string, value: unknown): Promise<void> {
    return this.kv.put(`cache:${key}`, JSON.stringify(value), { expirationTtl: 900 });
  }

  async wasNoted(uuid: string, issueId: string): Promise<boolean> {
    return (await this.kv.get(`noted:${uuid}:${issueId}`)) !== null;
  }

  markNoted(uuid: string, issueId: string): Promise<void> {
    return this.kv.put(`noted:${uuid}:${issueId}`, '1', { expirationTtl: 86_400 });
  }

  async getReport(id: string): Promise<StoredReport | null> {
    return this.kv.get<StoredReport>(`report:${id}`, 'json');
  }

  putReport(id: string, report: StoredReport): Promise<void> {
    return this.kv.put(`report:${id}`, JSON.stringify(report), { expirationTtl: 30 * 86_400 });
  }
}

export interface StoredReport {
  status: 'pending' | 'done';
  issueUrl: string | null;
  report: Report | null;
}
