import { realPrice } from '../api/futures.js';
import { futuresTakerFee } from '../constants/exchanges.js';
import { PERCENT } from '../constants/units.js';
import type { FundingRate } from '../interfaces/exchange.js';
import type { FuturesOpportunity } from '../interfaces/futures.js';

import { allows, type ExchangeRoles } from './roles.js';

export const MIN_LEVERAGE = 1;
export const MAX_LEVERAGE = 5;

export const clampLeverage = (leverage: number): number =>
  Math.max(MIN_LEVERAGE, Math.min(MAX_LEVERAGE, leverage));

export const predictedRateOf = (rate: FundingRate): number => {
  if (rate.hasPredictedRate) {
    return rate.predictedRate;
  }

  if (rate.indexPrice <= 0) {
    return 0;
  }

  return (rate.markPrice / rate.indexPrice - 1) * PERCENT;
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
  buyTick: number,
  sellTick: number
): number => {
  const buyAt = buy.nextFundingAt;
  const sellAt = sell.nextFundingAt;

  if (!buyAt || !sellAt) {
    return buyTick + sellTick;
  }

  if (buyAt.getTime() < sellAt.getTime()) {
    return buyTick;
  }

  if (sellAt.getTime() < buyAt.getTime()) {
    return sellTick;
  }

  return buyTick + sellTick;
};

export const buildFuturesOpportunity = (
  symbol: string,
  buy: FundingRate,
  sell: FundingRate,
  volumePerExchange: number
): FuturesOpportunity => {
  const buyMark = realPrice(buy.markPrice, buy.multiplier);
  const sellMark = realPrice(sell.markPrice, sell.multiplier);
  const priceSpread = buyMark > 0 ? (sellMark / buyMark - 1) * PERCENT : 0;
  const buyPredicted = predictedRateOf(buy);
  const sellPredicted = predictedRateOf(sell);
  const buyTick = (-volumePerExchange * buy.fundingRate) / PERCENT;
  const sellTick = (volumePerExchange * sell.fundingRate) / PERCENT;
  const buyFee = (volumePerExchange * 2 * futuresTakerFee(buy.exchange)) / PERCENT;
  const sellFee = (volumePerExchange * 2 * futuresTakerFee(sell.exchange)) / PERCENT;

  return {
    buy,
    buyPredictedRate: buyPredicted,
    buyTickProfit: buyTick,
    firstTickProfit: firstTickProfit(buy, sell, buyTick, sellTick),
    nextEventAt: nextEventAt(buy, sell),
    predictedRateSpread: sellPredicted - buyPredicted,
    priceSpread,
    rateSpread: sell.fundingRate - buy.fundingRate,
    roundTripFees: buyFee + sellFee,
    sell,
    sellPredictedRate: sellPredicted,
    sellTickProfit: sellTick,
    symbol,
    volumePerExchange,
  };
};

const worthTaking = (opportunity: FuturesOpportunity): boolean => {
  if (opportunity.rateSpread <= 0 || opportunity.firstTickProfit < 0) {
    return false;
  }

  return !(opportunity.priceSpread < 0 && opportunity.rateSpread <= -opportunity.priceSpread);
};

export const findFuturesArbitrages = (
  bySymbol: Map<string, FundingRate[]>,
  volume: number,
  leverage: number,
  roles?: ExchangeRoles
): FuturesOpportunity[] => {
  const volumePerExchange = volume * clampLeverage(leverage);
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

  return found.sort((first, second) => second.rateSpread - first.rateSpread);
};
