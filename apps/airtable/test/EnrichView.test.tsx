// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { outputById } from '../frontend/core/outputs';
import { buildPlan, type Estimate } from '../frontend/core/plan';
import { EnrichView, NEW_FIELD, type EnrichViewProps } from '../frontend/ui/EnrichView';
import { SettingsView } from '../frontend/ui/SettingsView';
import { mint } from './helpers';

afterEach(cleanup);

function props(over: Partial<EnrichViewProps> = {}): EnrichViewProps {
  return {
    tables: [{ id: 'tbl1', name: 'Watchlist' }],
    tableId: 'tbl1',
    onTable: vi.fn(),
    views: [{ id: 'viw1', name: 'Grid view' }],
    viewId: null,
    onView: vi.fn(),
    fields: [
      { id: 'fldMint', name: 'Mint', type: 'singleLineText' },
      { id: 'fldPrice', name: 'Price', type: 'currency' },
      { id: 'fldNotes', name: 'Notes', type: 'multilineText' },
      { id: 'fldDone', name: 'Checked', type: 'checkbox' },
    ],
    inputFieldId: 'fldMint',
    onInputField: vi.fn(),
    kind: 'token',
    onKind: vi.fn(),
    mapping: {},
    onToggleOutput: vi.fn(),
    onMapOutput: vi.fn(),
    overwrite: false,
    onOverwrite: vi.fn(),
    hasKey: true,
    onOpenSettings: vi.fn(),
    blocker: null,
    status: 'idle',
    plan: null,
    estimate: null,
    budget: 0,
    onBudget: vi.fn(),
    progress: null,
    result: null,
    error: null,
    onEstimate: vi.fn(),
    onRun: vi.fn(),
    onCancel: vi.fn(),
    ...over,
  };
}

describe('EnrichView', () => {
  it('lists token outputs and offers only compatible fields as targets', () => {
    const p = props({ mapping: { priceUsd: NEW_FIELD } });
    render(<EnrichView {...p} />);
    expect(screen.getByLabelText('Tracked traders holding')).toBeTruthy();
    const select = screen.getByLabelText('Field for Price (USD)') as HTMLSelectElement;
    const names = [...select.options].map((o) => o.text);
    expect(names).toEqual(['New field: StalkChain price USD', 'Price', 'Notes']);
    fireEvent.change(select, { target: { value: 'fldPrice' } });
    expect(p.onMapOutput).toHaveBeenCalledWith('priceUsd', 'fldPrice');
  });

  it('toggles outputs and switches to wallet outputs', () => {
    const p = props();
    const { rerender } = render(<EnrichView {...p} />);
    fireEvent.click(screen.getByLabelText('Total holders'));
    expect(p.onToggleOutput).toHaveBeenCalledWith('holdersTotal', true);
    fireEvent.click(screen.getByText('Wallets'));
    expect(p.onKind).toHaveBeenCalledWith('wallet');
    rerender(<EnrichView {...p} kind="wallet" />);
    expect(screen.getByLabelText('Realized PnL (USD)')).toBeTruthy();
    expect(screen.queryByLabelText('Total holders')).toBeNull();
  });

  it('only allows estimating once outputs are picked and nothing blocks', () => {
    const { rerender } = render(<EnrichView {...props()} />);
    expect((screen.getByText('Estimate credits') as HTMLButtonElement).disabled).toBe(true);
    const p = props({ mapping: { priceUsd: NEW_FIELD } });
    rerender(<EnrichView {...p} />);
    fireEvent.click(screen.getByText('Estimate credits'));
    expect(p.onEstimate).toHaveBeenCalled();
    rerender(<EnrichView {...props({ mapping: { priceUsd: NEW_FIELD }, blocker: 'Add your StalkChain API key first.' })} />);
    expect((screen.getByText('Estimate credits') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Add your StalkChain API key first.')).toBeTruthy();
  });

  it('shows the credit estimate before running and runs on click', () => {
    const rows = Array.from({ length: 3 }, (_, i) => ({ recordId: `r${i}`, input: mint(i), existing: {} }));
    const plan = buildPlan(rows, [{ output: outputById('trackedHolders')!, fieldId: 'f', fieldType: 'number' }], false);
    const estimate: Estimate = {
      calls: 3,
      credits: 1500,
      balance: 1000,
      bySource: [{ source: plan.calls[0].source, calls: 3, creditsPerCall: 500, quoted: true }],
    };
    const p = props({ mapping: { trackedHolders: 'f' }, status: 'ready', plan, estimate, budget: 1500 });
    render(<EnrichView {...p} />);
    expect(screen.getByText('~1,500')).toBeTruthy();
    expect(screen.getByText(/below the estimate/)).toBeTruthy();
    fireEvent.click(screen.getByText('Run enrichment'));
    expect(p.onRun).toHaveBeenCalled();
  });

  it('shows progress and a stop button while running', () => {
    const p = props({
      status: 'running',
      progress: { callsDone: 2, callsTotal: 4, creditsSpent: 500, recordsUpdated: 0, failures: [] },
    });
    render(<EnrichView {...p} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
    fireEvent.click(screen.getByText('Stop'));
    expect(p.onCancel).toHaveBeenCalled();
  });
});

describe('SettingsView', () => {
  it('saves to this browser when the user cannot edit the base', () => {
    const onSave = vi.fn();
    render(
      <SettingsView
        current={null}
        canSaveToBase={false}
        browserStorageAvailable
        busy={false}
        message={null}
        onSave={onSave}
        onRemove={vi.fn()}
        onDone={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText('sc_...'), { target: { value: 'sc_key_123456' } });
    fireEvent.click(screen.getByText('Check and save'));
    expect(onSave).toHaveBeenCalledWith('sc_key_123456', 'browser');
  });
});
