import { compatibleTypes } from '../core/fields';
import { SOURCES, outputsFor, type InputKind, type OutputDef, type SourceId } from '../core/outputs';
import type { Estimate, Plan } from '../core/plan';
import type { Progress, RunResult } from '../core/runner';

/** Mapping value meaning "create a new field for this output". */
export const NEW_FIELD = '__new__';

export interface Option {
  id: string;
  name: string;
}

export interface FieldOption extends Option {
  type: string;
}

export type Status = 'idle' | 'estimating' | 'ready' | 'running' | 'finished';

export interface EnrichViewProps {
  dark?: boolean;
  tables: Option[];
  tableId: string | null;
  onTable(id: string): void;
  views: Option[];
  viewId: string | null;
  onView(id: string | null): void;
  fields: FieldOption[];
  inputFieldId: string | null;
  onInputField(id: string): void;
  kind: InputKind;
  onKind(kind: InputKind): void;
  /** outputId -> target field id or NEW_FIELD. Absent = output not selected. */
  mapping: Record<string, string>;
  onToggleOutput(outputId: string, on: boolean): void;
  onMapOutput(outputId: string, fieldId: string): void;
  overwrite: boolean;
  onOverwrite(on: boolean): void;
  hasKey: boolean;
  onOpenSettings(): void;
  /** Why the user cannot run (missing permission, missing setup); null when ready. */
  blocker: string | null;
  status: Status;
  plan: Plan | null;
  estimate: Estimate | null;
  budget: number;
  onBudget(n: number): void;
  progress: Progress | null;
  result: RunResult | null;
  error: string | null;
  onEstimate(): void;
  onRun(): void;
  onCancel(): void;
}

const GROUP_TITLES: Record<SourceId, string> = {
  prices: 'Price',
  onchain: 'On-chain safety',
  quality: 'Quality',
  kolHolders: 'Tracked traders',
  walletPnl: 'PnL (Solana)',
  portfolio: 'Portfolio (Solana + EVM)',
};

const fmt = (n: number) => n.toLocaleString('en-US');

function OutputRow({ output, props }: { output: OutputDef; props: EnrichViewProps }) {
  const selected = output.id in props.mapping;
  const allowed = compatibleTypes(output.valueType);
  const candidates = props.fields.filter((f) => f.id !== props.inputFieldId && (allowed as string[]).includes(f.type));
  const id = `out-${output.id}`;
  return (
    <div className="out">
      <input
        id={id}
        type="checkbox"
        checked={selected}
        disabled={props.status === 'running'}
        onChange={(e) => props.onToggleOutput(output.id, e.target.checked)}
      />
      <label htmlFor={id}>{output.label}</label>
      {selected ? (
        <select
          aria-label={`Field for ${output.label}`}
          value={props.mapping[output.id]}
          disabled={props.status === 'running'}
          onChange={(e) => props.onMapOutput(output.id, e.target.value)}
        >
          <option value={NEW_FIELD}>New field: {output.fieldName}</option>
          {candidates.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      ) : (
        <span />
      )}
    </div>
  );
}

function EstimatePanel({ props }: { props: EnrichViewProps }) {
  const { plan, estimate } = props;
  if (!plan || !estimate) return null;
  const s = plan.skipped;
  const low = estimate.balance !== null && estimate.balance < estimate.credits;
  return (
    <div>
      <div className="estimate">
        <div className="stat">
          <b>{fmt(plan.rows.length)}</b>
          <span className="muted">records to fill</span>
        </div>
        <div className="stat">
          <b>{fmt(estimate.calls)}</b>
          <span className="muted">API calls</span>
        </div>
        <div className="stat">
          <b>~{fmt(estimate.credits)}</b>
          <span className="muted">credits{estimate.balance !== null ? ` of ${fmt(estimate.balance)}` : ''}</span>
        </div>
      </div>
      <table className="breakdown">
        <tbody>
          {estimate.bySource.map((b) => (
            <tr key={b.source.id}>
              <td>
                {b.source.tool} x {fmt(b.calls)}
              </td>
              <td>
                {fmt(b.creditsPerCall)} each{b.quoted ? '' : ' (list price)'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.invalid + s.unsupported + s.alreadyFilled > 0 && (
        <p className="muted">
          Skipped: {s.alreadyFilled > 0 && `${fmt(s.alreadyFilled)} already filled. `}
          {s.invalid > 0 && `${fmt(s.invalid)} not an address. `}
          {s.unsupported > 0 && `${fmt(s.unsupported)} on a chain these outputs do not cover.`}
        </p>
      )}
      {low && <div className="note warn">Your balance is below the estimate. The run stops when the credit limit is reached.</div>}
      <div className="row" style={{ marginTop: 10 }}>
        <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          Stop after
          <input
            type="number"
            min={0}
            step={250}
            style={{ width: 120 }}
            disabled={props.status === 'running'}
            value={props.budget}
            onChange={(e) => props.onBudget(Math.max(0, Number(e.target.value) || 0))}
          />
          credits
        </label>
      </div>
    </div>
  );
}

function ProgressPanel({ props }: { props: EnrichViewProps }) {
  const p = props.result ?? props.progress;
  if (!p) return null;
  const pct = p.callsTotal === 0 ? 100 : Math.round((p.callsDone / p.callsTotal) * 100);
  const r = props.result;
  return (
    <div style={{ marginTop: 12 }}>
      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <div className="muted">
        {fmt(p.callsDone)} of {fmt(p.callsTotal)} calls, {fmt(p.recordsUpdated)} records updated, {fmt(p.creditsSpent)} credits spent
      </div>
      {r && (
        <div className={`note ${r.stopReason === 'fatal' ? 'error' : r.stopReason === 'done' ? '' : 'warn'}`}>
          {r.stopReason === 'done' && 'Done.'}
          {r.stopReason === 'cancelled' && 'Stopped. Records fetched before you stopped were saved.'}
          {r.stopReason === 'budget' && 'Stopped at your credit limit. Run again to continue with the remaining records.'}
          {r.stopReason === 'fatal' && `Stopped: ${r.fatalMessage ?? 'the API refused the key'}.`}
          {r.failures.length > 0 && ` ${fmt(r.failures.length)} lookups failed (first: ${r.failures[0].message}).`}
        </div>
      )}
    </div>
  );
}

export function EnrichView(props: EnrichViewProps) {
  const running = props.status === 'running';
  const selectedCount = Object.keys(props.mapping).length;
  const outputs = outputsFor(props.kind);
  const groups = [...new Set(outputs.map((o) => o.source))].map((id) => ({
    source: SOURCES[id],
    outputs: outputs.filter((o) => o.source === id),
  }));
  const inputFields = props.fields.filter((f) => f.type === 'singleLineText' || f.type === 'multilineText' || f.type === 'formula' || f.type === 'url');
  return (
    <div className={`sc${props.dark ? ' dark' : ''}`}>
      <div className="header">
        <h1>
          <span className="logo">S</span> StalkChain enrich
        </h1>
        <button className="btn" onClick={props.onOpenSettings}>
          {props.hasKey ? 'API key' : 'Add API key'}
        </button>
      </div>

      {!props.hasKey && (
        <div className="note">
          Add your StalkChain API key to start. Get one at{' '}
          <a href="https://data.stalkchain.com/dashboard" target="_blank" rel="noreferrer">
            data.stalkchain.com/dashboard
          </a>
          .
        </div>
      )}

      <h2>Source</h2>
      <div className="grid">
        <label className="field">
          Table
          <select value={props.tableId ?? ''} disabled={running} onChange={(e) => props.onTable(e.target.value)}>
            <option value="" disabled>
              Pick a table
            </option>
            {props.tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          View
          <select value={props.viewId ?? ''} disabled={running} onChange={(e) => props.onView(e.target.value || null)}>
            <option value="">All records</option>
            {props.views.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Field with addresses
          <select value={props.inputFieldId ?? ''} disabled={running} onChange={(e) => props.onInputField(e.target.value)}>
            <option value="" disabled>
              Pick a field
            </option>
            {inputFields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span style={{ fontWeight: 500 }}>The field holds</span>
          <div className="seg" role="group" aria-label="Address type">
            <button aria-pressed={props.kind === 'token'} disabled={running} onClick={() => props.onKind('token')}>
              Token mints
            </button>
            <button aria-pressed={props.kind === 'wallet'} disabled={running} onClick={() => props.onKind('wallet')}>
              Wallets
            </button>
          </div>
        </div>
      </div>

      <h2>Fill these fields</h2>
      <div className="outputs">
        {groups.map((g) => (
          <div key={g.source.id}>
            <div className="group">
              <b>{GROUP_TITLES[g.source.id]}</b>
              <span className="cost">
                {g.source.fallbackCredits} credits per {g.source.batchSize > 1 ? `${g.source.batchSize} tokens` : props.kind === 'token' ? 'token' : 'wallet'}
              </span>
            </div>
            {g.outputs.map((o) => (
              <OutputRow key={o.id} output={o} props={props} />
            ))}
          </div>
        ))}
      </div>
      <p className="muted">
        {props.kind === 'token'
          ? 'Price, safety and quality cover Solana mints. Tracked-trader holders also cover EVM contracts.'
          : 'PnL covers Solana wallets. Portfolio covers Solana and EVM (Ethereum, Base, BSC, Monad, HyperEVM, Robinhood Chain).'}
      </p>
      <label className="row">
        <input type="checkbox" checked={props.overwrite} disabled={running} onChange={(e) => props.onOverwrite(e.target.checked)} />
        Overwrite cells that already have a value
      </label>

      <div className="note">
        The addresses in the chosen field are sent to data.stalkchain.com with your API key. Nothing else in the base leaves Airtable.
      </div>

      {props.blocker && <div className="note warn">{props.blocker}</div>}
      {props.error && <div className="note error">{props.error}</div>}

      <EstimatePanel props={props} />
      <ProgressPanel props={props} />

      <div className="row" style={{ marginTop: 14 }}>
        {running ? (
          <button className="btn danger" onClick={props.onCancel}>
            Stop
          </button>
        ) : (
          <>
            <button
              className="btn"
              disabled={props.blocker !== null || selectedCount === 0 || props.status === 'estimating'}
              onClick={props.onEstimate}
            >
              {props.status === 'estimating' ? 'Estimating...' : 'Estimate credits'}
            </button>
            <button
              className="btn primary"
              disabled={props.status !== 'ready' || props.blocker !== null || !props.plan || props.plan.rows.length === 0}
              onClick={props.onRun}
            >
              Run enrichment
            </button>
          </>
        )}
      </div>
    </div>
  );
}
