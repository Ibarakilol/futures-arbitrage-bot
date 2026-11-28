import type { FundingRate } from './exchange.js';

export interface FuturesOpportunity {
  buy: FundingRate;
  buyPredictedRate: number;
  buyTickProfit: number;
  firstTickProfit: number;
  nextEventAt: Date | null;
  predictedRateSpread: number;
  priceSpread: number;
  rateSpread: number;
  roundTripFees: number;
  sell: FundingRate;
  sellPredictedRate: number;
  sellTickProfit: number;
  symbol: string;
  volumePerExchange: number;
}

export interface EnrichedFuturesOpportunity {
  entrySpread: number;
  exitSpread: number;
  key: string;
  longEntryPrice: number;
  longLevels: number;
  longPriceHigh: number;
  longPriceLow: number;
  matchedQty: number;
  netProfit: number;
  opportunity: FuturesOpportunity;
  shortEntryPrice: number;
  shortLevels: number;
  shortPriceHigh: number;
  shortPriceLow: number;
}
