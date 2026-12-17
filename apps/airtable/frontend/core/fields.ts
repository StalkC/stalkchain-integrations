import type { ValueType } from './outputs';

/** Airtable field types the extension can write to (string values of the SDK's FieldType enum). */
export const WRITABLE_TYPES = ['number', 'currency', 'percent', 'checkbox', 'singleLineText', 'multilineText'] as const;
export type WritableType = (typeof WRITABLE_TYPES)[number];

export function isWritableType(type: string): type is WritableType {
  return (WRITABLE_TYPES as readonly string[]).includes(type);
}

/** Field types that make sense for a value, in order of preference. */
export function compatibleTypes(valueType: ValueType): WritableType[] {
  switch (valueType) {
    case 'boolean':
      return ['checkbox', 'singleLineText', 'multilineText'];
    case 'text':
      return ['singleLineText', 'multilineText'];
    case 'percent':
      return ['percent', 'number', 'singleLineText', 'multilineText'];
    case 'usd':
    case 'price':
      return ['currency', 'number', 'singleLineText', 'multilineText'];
    default:
      return ['number', 'currency', 'singleLineText', 'multilineText'];
  }
}

/** The field the extension creates when the user asks for a new one. Options follow the SDK's FieldOptions. */
export function newFieldSpec(valueType: ValueType): { type: WritableType; options: Record<string, unknown> | null } {
  switch (valueType) {
    case 'usd':
      return { type: 'currency', options: { precision: 2, symbol: '$' } };
    case 'price':
      // Memecoin prices go far below a cent, so keep 8 decimals.
      return { type: 'number', options: { precision: 8 } };
    case 'percent':
      return { type: 'percent', options: { precision: 1 } };
    case 'boolean':
      return { type: 'checkbox', options: { icon: 'check', color: 'greenBright' } };
    case 'text':
      return { type: 'singleLineText', options: null };
    default:
      return { type: 'number', options: { precision: 0 } };
  }
}

/**
 * Convert an API value into a cell value for the target field type.
 * Returns undefined when there is nothing to write (missing value or a type mismatch), so the cell is left alone.
 */
export function toCellValue(value: unknown, valueType: ValueType, fieldType: WritableType): unknown {
  if (value === null || value === undefined) return undefined;
  if (fieldType === 'checkbox') return typeof value === 'boolean' ? value : undefined;
  if (fieldType === 'singleLineText' || fieldType === 'multilineText') {
    if (typeof value === 'number') return valueType === 'percent' ? `${value}%` : String(value);
    if (typeof value === 'boolean') return value ? 'yes' : 'no';
    return typeof value === 'string' && value !== '' ? value : undefined;
  }
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n)) return undefined;
  // The API returns percentages as 0-100; Airtable percent fields store fractions (0.25 = 25%).
  if (fieldType === 'percent') return valueType === 'percent' ? n / 100 : n;
  return n;
}

export function isEmptyCell(value: unknown): boolean {
  return value === null || value === undefined || value === '' || value === false;
}
