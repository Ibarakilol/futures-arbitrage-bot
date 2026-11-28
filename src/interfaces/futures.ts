import type { Decimal } from 'decimal.js';

import type { FundingRate } from './exchange.js';

export interface FuturesOpportunity {
  buy: FundingRate;
  buyPredictedRate: Decimal;
  buyTickProfit: Decimal;
  firstTickProfit: Decimal;
  nextEventAt: Date | null;
  predictedRateSpread: Decimal;
  priceSpread: Decimal;
  rateSpread: Decimal;
  roundTripFees: Decimal;
  sell: FundingRate;
  sellPredictedRate: Decimal;
  sellTickProfit: Decimal;
  symbol: string;
  volumePerExchange: Decimal;
}

export interface EnrichedFuturesOpportunity {
  entrySpread: Decimal;
  exitSpread: Decimal;
  key: string;
  longEntryPrice: Decimal;
  longLevels: number;
  longPriceHigh: Decimal;
  longPriceLow: Decimal;
  matchedQty: Decimal;
  netProfit: Decimal;
  opportunity: FuturesOpportunity;
  shortEntryPrice: Decimal;
  shortLevels: number;
  shortPriceHigh: Decimal;
  shortPriceLow: Decimal;
}
