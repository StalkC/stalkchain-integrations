import { parseAddress } from './address';
import { isEmptyCell, type WritableType } from './fields';
import { SOURCES, type OutputDef, type SourceDef } from './outputs';

/** One selected output and the field it is written to. */
export interface Target {
  output: OutputDef;
  fieldId: string;
  fieldType: WritableType;
}

/** What the planner needs from a record: the input cell and the current target cells. */
export interface RowInput {
  recordId: string;
  input: unknown;
  /** Current cell value per target field id. */
  existing: Record<string, unknown>;
}

export interface Call {
  source: SourceDef;
  addresses: string[];
}

export interface PlannedRow {
  recordId: string;
  address: string;
  existing: Record<string, unknown>;
}

/** Up to CHUNK_SIZE distinct addresses and the calls that cover them; results are written after each chunk. */
export interface Chunk {
  addresses: string[];
  calls: Call[];
}

export interface Plan {
  targets: Target[];
  overwrite: boolean;
  rows: PlannedRow[];
  chunks: Chunk[];
  calls: Call[];
  skipped: { invalid: number; unsupported: number; alreadyFilled: number };
}

/** Matches the price tool's 50-mint batch, so each chunk is one price call plus the per-address calls. */
export const CHUNK_SIZE = 50;

/**
 * A record needs work when one of its target cells is empty. Unchecked checkboxes are a real answer
 * (false), so they only count as empty when every target is a checkbox.
 */
export function needsWork(targets: Target[], existing: Record<string, unknown>): boolean {
  const valued = targets.filter((t) => t.fieldType !== 'checkbox');
  const pool = valued.length > 0 ? valued : targets;
  return pool.some((t) => isEmptyCell(existing[t.fieldId]));
}

export function buildPlan(rows: RowInput[], targets: Target[], overwrite: boolean): Plan {
  const sourceIds = [...new Set(targets.map((t) => t.output.source))];
  const sources = sourceIds.map((id) => SOURCES[id]);
  const skipped = { invalid: 0, unsupported: 0, alreadyFilled: 0 };
  const planned: PlannedRow[] = [];
  const chains = new Map<string, 'solana' | 'evm'>();

  for (const row of rows) {
    const parsed = parseAddress(row.input);
    if (!parsed) {
      if (row.input !== null && row.input !== undefined && String(row.input).trim() !== '') skipped.invalid++;
      continue;
    }
    const usable = sources.filter((s) => s.accepts.includes(parsed.chain));
    if (usable.length === 0) {
      skipped.unsupported++;
      continue;
    }
    if (!overwrite && !needsWork(targets, row.existing)) {
      skipped.alreadyFilled++;
      continue;
    }
    planned.push({ recordId: row.recordId, address: parsed.address, existing: row.existing });
    chains.set(parsed.address, parsed.chain);
  }

  const unique = [...chains.keys()];
  const chunks: Chunk[] = [];
  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    const addresses = unique.slice(i, i + CHUNK_SIZE);
    const calls: Call[] = [];
    for (const source of sources) {
      const accepted = addresses.filter((a) => source.accepts.includes(chains.get(a)!));
      for (let j = 0; j < accepted.length; j += source.batchSize) {
        calls.push({ source, addresses: accepted.slice(j, j + source.batchSize) });
      }
    }
    chunks.push({ addresses, calls });
  }
  return { targets, overwrite, rows: planned, chunks, calls: chunks.flatMap((c) => c.calls), skipped };
}

export interface Estimate {
  calls: number;
  credits: number;
  bySource: { source: SourceDef; calls: number; creditsPerCall: number; quoted: boolean }[];
  balance: number | null;
}

export type Quoter = (tool: string, params: Record<string, unknown>) => Promise<{ credits: number; balance: number | null }>;

/** Price the plan with one free quote per tool; falls back to the published price if a quote fails. */
export async function estimate(plan: Plan, quote: Quoter): Promise<Estimate> {
  const bySource: Estimate['bySource'] = [];
  let balance: number | null = null;
  for (const id of new Set(plan.calls.map((c) => c.source.id))) {
    const calls = plan.calls.filter((c) => c.source.id === id);
    const source = SOURCES[id];
    let creditsPerCall = source.fallbackCredits;
    let quoted = false;
    try {
      const q = await quote(source.tool, source.args(calls[0].addresses));
      creditsPerCall = q.credits;
      quoted = true;
      balance = q.balance ?? balance;
    } catch {
      // The quote endpoint is a convenience; the openapi price is a safe stand-in and the run still caps each call.
    }
    bySource.push({ source, calls: calls.length, creditsPerCall, quoted });
  }
  return {
    calls: plan.calls.length,
    credits: bySource.reduce((sum, s) => sum + s.calls * s.creditsPerCall, 0),
    bySource,
    balance,
  };
}

