import { isEmptyCell, toCellValue } from './fields';
import type { Call, Estimate, Plan } from './plan';
import { StalkChainError, type ToolResponse } from './stalkchain';
import type { SourceId } from './outputs';

/** The slice of the Airtable Table model the runner writes through (Table#updateRecordsAsync). */
export interface RecordWriter {
  updateRecordsAsync(records: ReadonlyArray<{ id: string; fields: Record<string, unknown> }>): Promise<void>;
}

export type CallTool = (tool: string, args: Record<string, unknown>, maxCredits?: number) => Promise<ToolResponse>;

export interface Progress {
  callsDone: number;
  callsTotal: number;
  creditsSpent: number;
  recordsUpdated: number;
  failures: { address: string; tool: string; message: string }[];
}

export type StopReason = 'done' | 'cancelled' | 'budget' | 'fatal';

export interface RunResult extends Progress {
  stopReason: StopReason;
  fatalMessage?: string;
}

export interface RunOptions {
  plan: Plan;
  estimate: Estimate;
  callTool: CallTool;
  writer: RecordWriter;
  /** Stop before a call would take total spend above this. */
  maxCredits: number;
  onProgress?: (p: Progress) => void;
  signal?: AbortSignal;
  /** Parallel API calls. Kept low: the API is metered per key and rate limited. */
  concurrency?: number;
  /** Minimum gap between API call starts, in ms. */
  minIntervalMs?: number;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** Airtable allows 50 records per write and 15 writes per second; 100 ms between writes stays well under. */
export const WRITE_BATCH = 50;
const WRITE_GAP_MS = 100;

/** Errors that will fail every later call too: stop the run instead of burning through the table. */
function isFatal(err: unknown): boolean {
  if (!(err instanceof StalkChainError)) return false;
  return err.status === 401 || err.status === 402 || err.status === 403;
}

export async function runEnrichment(opts: RunOptions): Promise<RunResult> {
  const {
    plan,
    estimate,
    callTool,
    writer,
    maxCredits,
    onProgress,
    signal,
    concurrency = 2,
    minIntervalMs = 250,
    maxRetries = 3,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = opts;

  const perCall = new Map<SourceId, number>(estimate.bySource.map((s) => [s.source.id, s.creditsPerCall]));
  const progress: Progress = { callsDone: 0, callsTotal: plan.calls.length, creditsSpent: 0, recordsUpdated: 0, failures: [] };
  let committed = 0; // credits spent plus credits reserved by calls in flight
  // Cast so TS does not narrow to null: workers assign it from inside closures.
  let stop = null as { reason: StopReason; message?: string } | null;
  let nextStart = 0;

  const emit = () => onProgress?.({ ...progress, failures: [...progress.failures] });

  async function throttle() {
    const now = Date.now();
    const wait = Math.max(0, nextStart - now);
    nextStart = Math.max(now, nextStart) + minIntervalMs;
    if (wait > 0) await sleep(wait);
  }

  async function runCall(call: Call): Promise<Map<string, unknown> | null> {
    const cost = perCall.get(call.source.id) ?? call.source.fallbackCredits;
    if (committed + cost > maxCredits) {
      stop ??= { reason: 'budget' };
      return null;
    }
    committed += cost;
    const args = call.source.args(call.addresses);
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) {
        committed -= cost;
        stop ??= { reason: 'cancelled' };
        return null;
      }
      await throttle();
      try {
        const res = await callTool(call.source.tool, args, cost);
        const charged = res.charged ?? cost;
        committed += charged - cost;
        progress.creditsSpent += charged;
        progress.callsDone++;
        emit();
        return call.source.split(call.addresses, res.data);
      } catch (err) {
        const retryable = err instanceof StalkChainError && err.retryable;
        if (retryable && attempt < maxRetries) {
          const seconds = (err as StalkChainError).retryAfterSeconds;
          await sleep(seconds !== null ? seconds * 1000 : 1000 * 2 ** attempt);
          continue;
        }
        committed -= cost;
        const message = err instanceof Error ? err.message : String(err);
        if (isFatal(err)) {
          stop ??= { reason: 'fatal', message };
          return null;
        }
        for (const address of call.addresses) progress.failures.push({ address, tool: call.source.tool, message });
        progress.callsDone++;
        emit();
        return null;
      }
    }
  }

  async function writeUpdates(updates: { id: string; fields: Record<string, unknown> }[]) {
    for (let i = 0; i < updates.length; i += WRITE_BATCH) {
      await writer.updateRecordsAsync(updates.slice(i, i + WRITE_BATCH));
      progress.recordsUpdated += Math.min(WRITE_BATCH, updates.length - i);
      emit();
      await sleep(WRITE_GAP_MS);
    }
  }

  emit();
  for (const chunk of plan.chunks) {
    if (stop) break;
    const results = new Map<SourceId, Map<string, unknown>>();
    const queue = [...chunk.calls];
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      for (let call = queue.shift(); call && !stop; call = queue.shift()) {
        const got = await runCall(call);
        if (!got) continue;
        const bucket = results.get(call.source.id) ?? new Map<string, unknown>();
        for (const [address, data] of got) bucket.set(address, data);
        results.set(call.source.id, bucket);
      }
    });
    await Promise.all(workers);

    // Write whatever this chunk fetched, even if the run is stopping: those credits are already spent.
    const inChunk = new Set(chunk.addresses);
    const updates: { id: string; fields: Record<string, unknown> }[] = [];
    for (const row of plan.rows) {
      if (!inChunk.has(row.address)) continue;
      const fields: Record<string, unknown> = {};
      for (const t of plan.targets) {
        if (!plan.overwrite && t.fieldType !== 'checkbox' && !isEmptyCell(row.existing[t.fieldId])) continue;
        const data = results.get(t.output.source)?.get(row.address);
        if (data === undefined) continue;
        const value = toCellValue(t.output.pick(data), t.output.valueType, t.fieldType);
        if (value !== undefined) fields[t.fieldId] = value;
      }
      if (Object.keys(fields).length > 0) updates.push({ id: row.recordId, fields });
    }
    await writeUpdates(updates);
  }

  emit();
  return { ...progress, stopReason: stop?.reason ?? 'done', fatalMessage: stop?.message };
}
