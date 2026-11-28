import { validLevels } from '../api/order-book.js';
import type { LotRules } from '../interfaces/exchange.js';
import type { OrderBookLevel } from '../interfaces/order-book.js';

import { roundDownToStep, STEP_TOLERANCE } from './quantities.js';

const SLICE_COUNT = 5;
const SLICE_NOTIONAL_MARGIN = 1.1;

export interface UsdExecution {
  bestPrice: number;
  lastPrice: number;
  levels: number;
  ok: boolean;
  price: number;
}

const EMPTY_EXECUTION: UsdExecution = {
  bestPrice: 0,
  lastPrice: 0,
  levels: 0,
  ok: false,
  price: 0,
};

export const executionPriceForUsd = (
  levels: OrderBookLevel[],
  contractSize: number,
  targetUsd: number
): UsdExecution => {
  if (!validLevels(levels) || targetUsd <= 0) {
    return EMPTY_EXECUTION;
  }

  const size = contractSize > 0 ? contractSize : 1;
  let filledQty = 0;
  let filledUsd = 0;
  let lastPrice = 0;
  let used = 0;

  for (const level of levels) {
    lastPrice = level.price;
    used += 1;

    const levelQty = level.qty * size;
    const remaining = targetUsd - filledUsd;

    if (level.price * levelQty >= remaining) {
      filledQty += remaining / level.price;
      filledUsd = targetUsd;

      break;
    }

    filledQty += levelQty;
    filledUsd += level.price * levelQty;
  }

  if (filledUsd < targetUsd && lastPrice > 0) {
    filledQty += (targetUsd - filledUsd) / lastPrice;
    filledUsd = targetUsd;
  }

  if (filledQty <= 0) {
    return EMPTY_EXECUTION;
  }

  return {
    bestPrice: levels[0].price,
    lastPrice,
    levels: used,
    ok: true,
    price: filledUsd / filledQty,
  };
};

export const usdDepth = (levels: OrderBookLevel[], contractSize: number): number => {
  if (!validLevels(levels)) {
    return 0;
  }

  const size = contractSize > 0 ? contractSize : 1;

  return levels.reduce((total, level) => total + level.price * level.qty * size, 0);
};

// Both legs share one qty, so it follows the coarser of the two lot steps.
export const matchedLot = (qty: number, longLot: LotRules, shortLot: LotRules): number =>
  roundDownToStep(qty, Math.max(longLot.qtyStep, shortLot.qtyStep));

export const refuseReason = (lot: LotRules, qty: number, price: number): string => {
  if (qty <= 0) {
    return 'объём обнулился после округления';
  }

  if (lot.minQty > 0 && qty < lot.minQty) {
    return `объём ${qty} меньше минимального лота ${lot.minQty}`;
  }

  if (lot.minNotional > 0 && qty * price < lot.minNotional) {
    return `сумма $${(qty * price).toFixed(2)} меньше минимальной $${lot.minNotional.toFixed(2)}`;
  }

  return '';
};

const stepsIn = (total: number, step: number): number => Math.floor(total / step + STEP_TOLERANCE);

// The price can drift between sizing and the order, so a slice keeps some room above the minimum notional.
export const minSliceQty = (lot: LotRules, price: number): number => {
  const notionalQty = price > 0 ? (lot.minNotional * SLICE_NOTIONAL_MARGIN) / price : 0;

  return Math.max(lot.minQty, notionalQty);
};

export const sliceCount = (total: number, step: number, parts: number, minQty = 0): number => {
  let count = parts;

  if (step > 0) {
    const minSteps = Math.max(Math.ceil(minQty / step - STEP_TOLERANCE), 1);

    count = Math.min(parts, Math.floor(stepsIn(total, step) / minSteps));
  } else if (minQty > 0) {
    count = Math.min(parts, Math.floor(total / minQty));
  }

  return Math.max(count, 1);
};

export const sliceQuantities = (
  total: number,
  step: number,
  parts: number,
  minQty = 0
): number[] => {
  const count = sliceCount(total, step, parts, minQty);

  if (count === 1) {
    return [total];
  }

  let quantities: number[];

  if (step > 0) {
    const steps = stepsIn(total, step);
    const base = Math.floor(steps / count);
    const extra = steps % count;

    quantities = Array.from(
      { length: count - 1 },
      (_, index) => (base + (index < extra ? 1 : 0)) * step
    );
  } else {
    quantities = Array.from({ length: count - 1 }, () => total / count);
  }

  const assigned = quantities.reduce((sum, quantity) => sum + quantity, 0);

  return [...quantities, total - assigned];
};

export const slicePlan = (
  qty: number,
  longLot: LotRules,
  shortLot: LotRules,
  longPrice: number,
  shortPrice: number
): number[] =>
  sliceQuantities(
    qty,
    Math.max(longLot.qtyStep, shortLot.qtyStep),
    SLICE_COUNT,
    Math.max(minSliceQty(longLot, longPrice), minSliceQty(shortLot, shortPrice))
  );
