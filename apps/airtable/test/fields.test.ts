import { describe, expect, it } from 'vitest';
import { compatibleTypes, isEmptyCell, newFieldSpec, toCellValue } from '../frontend/core/fields';

describe('toCellValue', () => {
  it('stores API percentages (0-100) as Airtable percent fractions', () => {
    expect(toCellValue(25, 'percent', 'percent')).toBe(0.25);
    expect(toCellValue(25, 'percent', 'number')).toBe(25);
    expect(toCellValue(25, 'percent', 'singleLineText')).toBe('25%');
  });

  it('writes numbers to number and currency fields and skips non-numbers', () => {
    expect(toCellValue(0.00001234, 'price', 'number')).toBe(0.00001234);
    expect(toCellValue(1500.5, 'usd', 'currency')).toBe(1500.5);
    expect(toCellValue('n/a', 'usd', 'currency')).toBeUndefined();
    expect(toCellValue(Number.NaN, 'number', 'number')).toBeUndefined();
  });

  it('leaves cells alone when the API has no value', () => {
    expect(toCellValue(null, 'number', 'number')).toBeUndefined();
    expect(toCellValue(undefined, 'text', 'singleLineText')).toBeUndefined();
    expect(toCellValue('', 'text', 'singleLineText')).toBeUndefined();
  });

  it('handles booleans for checkbox and text fields', () => {
    expect(toCellValue(true, 'boolean', 'checkbox')).toBe(true);
    expect(toCellValue(false, 'boolean', 'checkbox')).toBe(false);
    expect(toCellValue('yes', 'boolean', 'checkbox')).toBeUndefined();
    expect(toCellValue(false, 'boolean', 'singleLineText')).toBe('no');
  });
});

describe('field specs', () => {
  it('creates fields whose type is compatible with the value', () => {
    for (const vt of ['usd', 'price', 'number', 'percent', 'boolean', 'text'] as const) {
      expect(compatibleTypes(vt)).toContain(newFieldSpec(vt).type);
    }
  });

  it('keeps 8 decimals for token prices', () => {
    expect(newFieldSpec('price')).toEqual({ type: 'number', options: { precision: 8 } });
  });

  it('treats null, empty string and unchecked as empty', () => {
    expect([null, undefined, '', false].every(isEmptyCell)).toBe(true);
    expect([0, 'x', true].some(isEmptyCell)).toBe(false);
  });
});
