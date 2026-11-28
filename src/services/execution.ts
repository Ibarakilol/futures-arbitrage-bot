import type { Decimal } from 'decimal.js';

import { validLevels } from '../api/order-book.js';
import type { LotRules } from '../interfaces/exchange.js';
import type { OrderBookLevel } from '../interfaces/order-book.js';
import { decimal, maxDecimal, sumDecimals } from '../utils/decimal.js';

import { roundDownToStep, STEP_TOLERANCE } from './quantities.js';

const SLICE_COUNT = 5;
const SLICE_NOTIONAL_MARGIN = decimal('1.1');

export interface UsdExecution {
  bestPrice: Decimal;
  lastPrice: Decimal;
  levels: number;
  ok: boolean;
  price: Decimal;
}

const EMPTY_EXECUTION: UsdExecution = {
  bestPrice: decimal(0),
  lastPrice: decimal(0),
  levels: 0,
  ok: false,
  price: decimal(0),
};

export const executionPriceForUsd = (
  levels: OrderBookLevel[],
  contractSize: Decimal,
  targetUsd: Decimal
): UsdExecution => {
  if (!validLevels(levels) || targetUsd.lte(0)) {
    return EMPTY_EXECUTION;
  }

  const size = contractSize.gt(0) ? contractSize : decimal(1);
  let filledQty = decimal(0);
  let filledUsd = decimal(0);
  let lastPrice = decimal(0);
  let used = 0;

  for (const level of levels) {
    lastPrice = level.price;
    used += 1;

    const levelQty = level.qty.mul(size);
    const remaining = targetUsd.sub(filledUsd);

    if (level.price.mul(levelQty).gte(remaining)) {
      filledQty = filledQty.add(remaining.div(level.price));
      filledUsd = targetUsd;

      break;
    }

    filledQty = filledQty.add(levelQty);
    filledUsd = filledUsd.add(level.price.mul(levelQty));
  }

  if (filledUsd.lt(targetUsd) && lastPrice.gt(0)) {
    filledQty = filledQty.add(targetUsd.sub(filledUsd).div(lastPrice));
    filledUsd = targetUsd;
  }

  if (filledQty.lte(0)) {
    return EMPTY_EXECUTION;
  }

  return {
    bestPrice: levels[0].price,
    lastPrice,
    levels: used,
    ok: true,
    price: filledUsd.div(filledQty),
  };
};

export const usdDepth = (levels: OrderBookLevel[], contractSize: Decimal): Decimal => {
  if (!validLevels(levels)) {
    return decimal(0);
  }

  const size = contractSize.gt(0) ? contractSize : decimal(1);

  return sumDecimals(levels.map((level) => level.price.mul(level.qty).mul(size)));
};

// Both legs share one qty, so it follows the coarser of the two lot steps.
export const matchedLot = (qty: Decimal, longLot: LotRules, shortLot: LotRules): Decimal =>
  roundDownToStep(qty, maxDecimal(longLot.qtyStep, shortLot.qtyStep));

export const refuseReason = (lot: LotRules, qty: Decimal, price: Decimal): string => {
  if (qty.lte(0)) {
    return 'объём обнулился после округления';
  }

  if (lot.minQty.gt(0) && qty.lt(lot.minQty)) {
    return `объём ${qty.toString()} меньше минимального лота ${lot.minQty.toString()}`;
  }

  if (lot.minNotional.gt(0) && qty.mul(price).lt(lot.minNotional)) {
    return `сумма $${qty.mul(price).toFixed(2)} меньше минимальной $${lot.minNotional.toFixed(2)}`;
  }

  return '';
};

const stepsIn = (total: Decimal, step: Decimal): Decimal =>
  total.div(step).add(STEP_TOLERANCE).floor();

// The price can drift between sizing and the order, so a slice keeps some room above the minimum notional.
export const minSliceQty = (lot: LotRules, price: Decimal): Decimal => {
  const notionalQty = price.gt(0)
    ? lot.minNotional.mul(SLICE_NOTIONAL_MARGIN).div(price)
    : decimal(0);

  return maxDecimal(lot.minQty, notionalQty);
};

export const sliceCount = (
  total: Decimal,
  step: Decimal,
  parts: number,
  minQty: Decimal = decimal(0)
): number => {
  let count = parts;

  if (step.gt(0)) {
    const minSteps = maxDecimal(minQty.div(step).sub(STEP_TOLERANCE).ceil(), decimal(1));

    count = Math.min(parts, stepsIn(total, step).div(minSteps).floor().toNumber());
  } else if (minQty.gt(0)) {
    count = Math.min(parts, total.div(minQty).floor().toNumber());
  }

  return Math.max(count, 1);
};

export const sliceQuantities = (
  total: Decimal,
  step: Decimal,
  parts: number,
  minQty: Decimal = decimal(0)
): Decimal[] => {
  const count = sliceCount(total, step, parts, minQty);

  if (count === 1) {
    return [total];
  }

  let quantities: Decimal[];

  if (step.gt(0)) {
    const steps = stepsIn(total, step);
    const base = steps.div(count).floor();
    const extra = steps.mod(count).toNumber();

    quantities = Array.from({ length: count - 1 }, (_, index) =>
      base.add(index < extra ? 1 : 0).mul(step)
    );
  } else {
    quantities = Array.from({ length: count - 1 }, () => total.div(count));
  }

  return [...quantities, total.sub(sumDecimals(quantities))];
};

export const slicePlan = (
  qty: Decimal,
  longLot: LotRules,
  shortLot: LotRules,
  longPrice: Decimal,
  shortPrice: Decimal
): Decimal[] =>
  sliceQuantities(
    qty,
    maxDecimal(longLot.qtyStep, shortLot.qtyStep),
    SLICE_COUNT,
    maxDecimal(minSliceQty(longLot, longPrice), minSliceQty(shortLot, shortPrice))
  );
