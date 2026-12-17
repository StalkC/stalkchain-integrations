// Screenshot harness: renders the real EnrichView and SettingsView components with sample state next to
// a mock Airtable grid. Used only by scripts/screenshots.mjs to produce listing/screenshots.
import { createRoot } from 'react-dom/client';
import { outputById } from '../frontend/core/outputs';
import { buildPlan, type Estimate } from '../frontend/core/plan';
import { EnrichView, NEW_FIELD, type EnrichViewProps } from '../frontend/ui/EnrichView';
import { SettingsView } from '../frontend/ui/SettingsView';
import { CSS } from '../frontend/ui/styles';

const MINTS = [
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
  'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
];

const noop = () => {};
const targets = [
  { output: outputById('priceUsd')!, fieldId: 'fP', fieldType: 'number' as const },
  { output: outputById('holdersTotal')!, fieldId: 'fH', fieldType: 'number' as const },
  { output: outputById('organicScore')!, fieldId: 'fO', fieldType: 'number' as const },
  { output: outputById('trackedHolders')!, fieldId: 'fT', fieldType: 'number' as const },
];
// 120 distinct sample mints: the real ones above with a varied base58 suffix.
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const rows = Array.from({ length: 120 }, (_, i) => ({
  recordId: `r${i}`,
  input: MINTS[i % MINTS.length].slice(0, 41) + B58[i % 58] + B58[Math.floor(i / 58)] + 'x',
  existing: {},
}));
const plan = buildPlan(rows, targets, false);
const estimate: Estimate = {
  calls: plan.calls.length,
  credits: 0,
  balance: 2_000_000,
  bySource: [...new Set(plan.calls.map((c) => c.source))].map((source) => {
    const calls = plan.calls.filter((c) => c.source === source).length;
    return { source, calls, creditsPerCall: source.fallbackCredits, quoted: true };
  }),
};
estimate.credits = estimate.bySource.reduce((s, b) => s + b.calls * b.creditsPerCall, 0);

const base: EnrichViewProps = {
  tables: [{ id: 'tbl1', name: 'Token watchlist' }],
  tableId: 'tbl1',
  onTable: noop,
  views: [{ id: 'v1', name: 'Grid view' }],
  viewId: null,
  onView: noop,
  fields: [
    { id: 'fMint', name: 'Mint', type: 'singleLineText' },
    { id: 'fP', name: 'StalkChain price USD', type: 'number' },
    { id: 'fH', name: 'StalkChain holders', type: 'number' },
    { id: 'fO', name: 'StalkChain organic score', type: 'number' },
    { id: 'fT', name: 'StalkChain tracked holders', type: 'number' },
  ],
  inputFieldId: 'fMint',
  onInputField: noop,
  kind: 'token',
  onKind: noop,
  mapping: { priceUsd: 'fP', holdersTotal: 'fH', organicScore: 'fO', trackedHolders: 'fT', rugged: NEW_FIELD },
  onToggleOutput: noop,
  onMapOutput: noop,
  overwrite: false,
  onOverwrite: noop,
  hasKey: true,
  onOpenSettings: noop,
  blocker: null,
  status: 'idle',
  plan: null,
  estimate: null,
  budget: 0,
  onBudget: noop,
  progress: null,
  result: null,
  error: null,
  onEstimate: noop,
  onRun: noop,
  onCancel: noop,
};

const filled = [
  ['BONK', '0.00002104', '1,012,388', '93', '41'],
  ['WIF', '0.8412', '231,904', '88', '36'],
  ['JUP', '0.5127', '742,615', '95', '52'],
  ['POPCAT', '0.3390', '118,230', '81', '19'],
  ['', '', '', '', ''],
  ['', '', '', '', ''],
];

function Grid({ fillRows }: { fillRows: number }) {
  return (
    <div className="grid-mock">
      <div className="tb">Token watchlist</div>
      <table>
        <thead>
          <tr>
            <th>Mint</th>
            <th>Name</th>
            <th>StalkChain price USD</th>
            <th>StalkChain holders</th>
            <th>StalkChain organic score</th>
            <th>StalkChain tracked holders</th>
          </tr>
        </thead>
        <tbody>
          {MINTS.map((m, i) => (
            <tr key={m}>
              <td className="mono">{m.slice(0, 6)}...{m.slice(-4)}</td>
              <td>{filled[i][0] || 'New token'}</td>
              {filled[i].slice(1).map((v, j) => (
                <td key={j} className="num">
                  {i < fillRows ? v : ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SHELL_CSS = `
body { margin: 0; background: #f3f4f6; font: 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.shell { display: grid; grid-template-columns: 1fr 460px; height: 100vh; }
.grid-mock { background: #fff; border-right: 1px solid #d9dbe0; overflow: hidden; }
.grid-mock .tb { background: #166ee1; color: #fff; padding: 12px 16px; font-weight: 600; font-size: 14px; }
.grid-mock table { border-collapse: collapse; width: 100%; }
.grid-mock th { background: #f5f5f5; text-align: left; font-weight: 500; color: #333; padding: 8px; border: 1px solid #e1e3e6; font-size: 12px; }
.grid-mock td { padding: 8px; border: 1px solid #eceef1; height: 20px; }
.grid-mock .num { text-align: right; font-variant-numeric: tabular-nums; }
.grid-mock .mono { font-family: ui-monospace, Menlo, monospace; font-size: 12px; }
.panel { overflow: auto; background: #fff; }
.panel .sc { min-height: 100%; }
`;

function Shot() {
  const which = new URLSearchParams(location.search).get('shot');
  let panel: React.ReactNode;
  let fillRows = 0;
  if (which === 'settings') {
    panel = (
      <SettingsView
        current={{ scope: 'browser', masked: 'sc_liv...9f2a' }}
        canSaveToBase
        browserStorageAvailable
        busy={false}
        message={{ kind: 'ok', text: 'Key saved. Balance: 2,000,000 credits.' }}
        onSave={noop}
        onRemove={noop}
        onDone={noop}
      />
    );
  } else if (which === 'estimate') {
    panel = <EnrichView {...base} status="ready" plan={plan} estimate={estimate} budget={estimate.credits} />;
  } else if (which === 'running') {
    fillRows = 4;
    panel = (
      <EnrichView
        {...base}
        status="running"
        plan={plan}
        estimate={estimate}
        budget={estimate.credits}
        progress={{ callsDone: Math.round(plan.calls.length * 0.62), callsTotal: plan.calls.length, creditsSpent: Math.round(estimate.credits * 0.62), recordsUpdated: 150, failures: [] }}
      />
    );
  } else {
    panel = <EnrichView {...base} />;
  }
  return (
    <div className="shell">
      <Grid fillRows={fillRows} />
      <div
        className="panel"
        ref={(el) => {
          // Scroll the estimate and progress views to the bottom, where the run controls are.
          if (el && (which === 'estimate' || which === 'running')) el.scrollTop = el.scrollHeight;
        }}
      >
        {panel}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <>
    <style>{CSS + SHELL_CSS}</style>
    <Shot />
  </>,
);
