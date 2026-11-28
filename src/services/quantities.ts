import type { Decimal } from 'decimal.js';

import { decimal } from '../utils/decimal.js';

export const STEP_TOLERANCE = decimal('1e-9');

export const roundDownToStep = (qty: Decimal, step: Decimal): Decimal => {
  if (step.lte(0) || !qty.isFinite()) {
    return qty;
  }

  return qty.div(step).add(STEP_TOLERANCE).floor().mul(step);
};
