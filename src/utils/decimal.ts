import { Decimal } from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });

export const decimal = (value: Decimal.Value): Decimal => new Decimal(value);

export const minDecimal = (...values: Decimal[]): Decimal =>
  values.reduce((lowest, value) => (value.lt(lowest) ? value : lowest));

export const maxDecimal = (...values: Decimal[]): Decimal =>
  values.reduce((highest, value) => (value.gt(highest) ? value : highest));

export const sumDecimals = (values: Decimal[]): Decimal =>
  values.reduce((total, value) => total.add(value), decimal(0));
