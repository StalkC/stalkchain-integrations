import { describe, expect, it } from 'vitest';
import { outputById } from '../frontend/core/outputs';
import { buildPlan, estimate, needsWork, type Target } from '../frontend/core/plan';
import { mint } from './helpers';

const t = (id: string, fieldId: string, fieldType: Target['fieldType'] = 'number'): Target => ({
  output: outputById(id)!,
  fieldId,
  fieldType,
});

const EVM = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

describe('buildPlan', () => {
  it('dedupes addresses, batches prices by 50 and calls per-token tools once per mint', () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({ recordId: `rec${i}`, input: mint(i % 60), existing: {} }));
    const plan = buildPlan(rows, [t('priceUsd', 'fP'), t('holdersTotal', 'fH')], false);
    expect(plan.rows).toHaveLength(120);
    const prices = plan.calls.filter((c) => c.source.id === 'prices');
    const onchain = plan.calls.filter((c) => c.source.id === 'onchain');
    expect(prices.map((c) => c.addresses.length)).toEqual([50, 10]);
    expect(onchain).toHaveLength(60);
    expect(plan.chunks).toHaveLength(2);
  });

  it('skips non-addresses, unsupported chains and filled rows, and counts each', () => {
    const rows = [
      { recordId: 'a', input: 'not an address', existing: {} },
      { recordId: 'b', input: '', existing: {} },
      { recordId: 'c', input: EVM, existing: {} },
      { recordId: 'd', input: mint(1), existing: { fP: 1.2 } },
      { recordId: 'e', input: mint(2), existing: { fP: null } },
    ];
    const plan = buildPlan(rows, [t('priceUsd', 'fP')], false);
    expect(plan.rows.map((r) => r.recordId)).toEqual(['e']);
    expect(plan.skipped).toEqual({ invalid: 1, unsupported: 1, alreadyFilled: 1 });
  });

  it('refills filled rows when overwrite is on', () => {
    const rows = [{ recordId: 'd', input: mint(1), existing: { fP: 1.2 } }];
    expect(buildPlan(rows, [t('priceUsd', 'fP')], true).rows).toHaveLength(1);
  });

  it('sends EVM contracts only to tools that accept them', () => {
    const rows = [
      { recordId: 'a', input: EVM, existing: {} },
      { recordId: 'b', input: mint(3), existing: {} },
    ];
    const plan = buildPlan(rows, [t('priceUsd', 'fP'), t('trackedHolders', 'fT')], false);
    const kol = plan.calls.filter((c) => c.source.id === 'kolHolders').flatMap((c) => c.addresses);
    const prices = plan.calls.filter((c) => c.source.id === 'prices').flatMap((c) => c.addresses);
    expect(kol).toEqual([EVM, mint(3)]);
    expect(prices).toEqual([mint(3)]);
  });
});

describe('needsWork', () => {
  it('ignores unchecked checkboxes when value fields are present', () => {
    const targets = [t('priceUsd', 'fP'), t('rugged', 'fR', 'checkbox')];
    expect(needsWork(targets, { fP: 1, fR: false })).toBe(false);
    expect(needsWork(targets, { fP: null, fR: true })).toBe(true);
  });

  it('treats an all-checkbox row as empty only when every box is unchecked', () => {
    const targets = [t('rugged', 'fR', 'checkbox')];
    expect(needsWork(targets, { fR: false })).toBe(true);
    expect(needsWork(targets, { fR: true })).toBe(false);
  });
});

describe('estimate', () => {
  const rows = Array.from({ length: 75 }, (_, i) => ({ recordId: `r${i}`, input: mint(i), existing: {} }));
  const plan = buildPlan(rows, [t('priceUsd', 'fP'), t('trackedHolders', 'fT')], false);

  it('multiplies the quoted price per call by the number of calls', async () => {
    const quoted: string[] = [];
    const e = await estimate(plan, async (tool) => {
      quoted.push(tool);
      return { credits: tool === 'stalkchain_token_prices' ? 250 : 500, balance: 100_000 };
    });
    expect(quoted).toEqual(['stalkchain_token_prices', 'stalkchain_fomo_kol_holders']);
    expect(e.calls).toBe(2 + 75);
    expect(e.credits).toBe(2 * 250 + 75 * 500);
    expect(e.balance).toBe(100_000);
  });

  it('falls back to the published price when the quote fails', async () => {
    const e = await estimate(plan, async () => {
      throw new Error('offline');
    });
    expect(e.bySource.every((b) => !b.quoted)).toBe(true);
    expect(e.credits).toBe(2 * 250 + 75 * 500);
  });
});
