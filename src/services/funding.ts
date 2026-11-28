import type { Decimal } from 'decimal.js';

import { realPrice } from '../api/futures.js';
import { futuresTakerFee } from '../constants/exchanges.js';
import { PERCENT } from '../constants/units.js';
import type { FundingRate } from '../interfaces/exchange.js';
import type { FuturesOpportunity } from '../interfaces/futures.js';
import { decimal } from '../utils/decimal.js';

import { allows, type ExchangeRoles } from './roles.js';

export const MIN_LEVERAGE = 1;
export const MAX_LEVERAGE = 5;

export const clampLeverage = (leverage: number): number =>
  Math.max(MIN_LEVERAGE, Math.min(MAX_LEVERAGE, leverage));

export const predictedRateOf = (rate: FundingRate): Decimal => {
  if (rate.hasPredictedRate) {
    return rate.predictedRate;
  }

  if (rate.indexPrice.lte(0)) {
    return decimal(0);
  }

  return rate.markPrice.div(rate.indexPrice).sub(1).mul(PERCENT);
};

const nextEventAt = (buy: FundingRate, sell: FundingRate): Date | null => {
  const buyAt = buy.nextFundingAt;
  const sellAt = sell.nextFundingAt;

  if (!buyAt || !sellAt || buyAt.getTime() !== sellAt.getTime()) {
    return null;
  }

  return buyAt;
};

const firstTickProfit = (
  buy: FundingRate,
  sell: FundingRate,
  buyTick: Decimal,
  sellTick: Decimal
): Decimal => {
  const buyAt = buy.nextFundingAt;
  const sellAt = sell.nextFundingAt;

  if (!buyAt || !sellAt) {
    return buyTick.add(sellTick);
  }

  if (buyAt.getTime() < sellAt.getTime()) {
    return buyTick;
  }

  if (sellAt.getTime() < buyAt.getTime()) {
    return sellTick;
  }

  return buyTick.add(sellTick);
};

export const buildFuturesOpportunity = (
  symbol: string,
  buy: FundingRate,
  sell: FundingRate,
  volumePerExchange: Decimal
): FuturesOpportunity => {
  const buyMark = realPrice(buy.markPrice, buy.multiplier);
  const sellMark = realPrice(sell.markPrice, sell.multiplier);
  const priceSpread = buyMark.gt(0) ? sellMark.div(buyMark).sub(1).mul(PERCENT) : decimal(0);
  const buyPredicted = predictedRateOf(buy);
  const sellPredicted = predictedRateOf(sell);
  const buyTick = volumePerExchange.mul(buy.fundingRate).neg().div(PERCENT);
  const sellTick = volumePerExchange.mul(sell.fundingRate).div(PERCENT);
  const buyFee = volumePerExchange.mul(2).mul(futuresTakerFee(buy.exchange)).div(PERCENT);
  const sellFee = volumePerExchange.mul(2).mul(futuresTakerFee(sell.exchange)).div(PERCENT);

  return {
    buy,
    buyPredictedRate: buyPredicted,
    buyTickProfit: buyTick,
    firstTickProfit: firstTickProfit(buy, sell, buyTick, sellTick),
    nextEventAt: nextEventAt(buy, sell),
    predictedRateSpread: sellPredicted.sub(buyPredicted),
    priceSpread,
    rateSpread: sell.fundingRate.sub(buy.fundingRate),
    roundTripFees: buyFee.add(sellFee),
    sell,
    sellPredictedRate: sellPredicted,
    sellTickProfit: sellTick,
    symbol,
    volumePerExchange,
  };
};

const worthTaking = (opportunity: FuturesOpportunity): boolean => {
  if (opportunity.rateSpread.lte(0) || opportunity.firstTickProfit.lt(0)) {
    return false;
  }

  return !(
    opportunity.priceSpread.lt(0) && opportunity.rateSpread.lte(opportunity.priceSpread.neg())
  );
};

export const findFuturesArbitrages = (
  bySymbol: Map<string, FundingRate[]>,
  volume: Decimal,
  leverage: number,
  roles?: ExchangeRoles
): FuturesOpportunity[] => {
  const volumePerExchange = volume.mul(clampLeverage(leverage));
  const found: FuturesOpportunity[] = [];

  for (const [symbol, rates] of bySymbol) {
    for (const buy of rates) {
      for (const sell of rates) {
        if (buy.exchange === sell.exchange) {
          continue;
        }

        if (roles && !allows(roles, buy.exchange, sell.exchange)) {
          continue;
        }

        const opportunity = buildFuturesOpportunity(symbol, buy, sell, volumePerExchange);

        if (worthTaking(opportunity)) {
          found.push(opportunity);
        }
      }
    }
  }

  return found.sort((first, second) => second.rateSpread.cmp(first.rateSpread));
};
