import type { Decimal } from 'decimal.js';

import type { OrderBookLevel } from '../interfaces/order-book.js';
import { decimal } from '../utils/decimal.js';

const PAIR_SIZE = 2;

export const asDecimal = (value: unknown): Decimal => {
  try {
    const parsed = decimal(
      typeof value === 'number' || typeof value === 'string' ? value : Number(value)
    );

    return parsed.isNaN() ? decimal(0) : parsed;
  } catch {
    return decimal(0);
  }
};

export const asFloat = (value: unknown): number => {
  const parsed = Number(value);

  return Number.isNaN(parsed) ? 0 : parsed;
};

export const asInt = (value: unknown): number => {
  const parsed = asFloat(value);

  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
};

export const asString = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value);

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const asRecord = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

export const asRows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(asRecord) : [];

export const levelsFrom = (pairs: unknown): OrderBookLevel[] => {
  if (!Array.isArray(pairs)) {
    return [];
  }

  return pairs
    .filter((pair): pair is unknown[] => Array.isArray(pair) && pair.length >= PAIR_SIZE)
    .map((pair) => ({ price: asDecimal(pair[0]), qty: asDecimal(pair[1]) }));
};
