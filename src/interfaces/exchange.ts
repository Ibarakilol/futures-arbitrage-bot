import type { Decimal } from 'decimal.js';

import { decimal } from '../utils/decimal.js';

export const DEFAULT_INTERVAL_HOURS = 8;

export interface LotRules {
  minNotional: Decimal;
  minQty: Decimal;
  qtyStep: Decimal;
}

export interface FundingRate {
  contractSize: Decimal;
  exchange: string;
  fundingRate: Decimal;
  futuresLink: string;
  hasPredictedRate: boolean;
  indexPrice: Decimal;
  intervalHours: number;
  lot: LotRules;
  markPrice: Decimal;
  multiplier: Decimal;
  nextFundingAt: Date | null;
  predictedRate: Decimal;
  rawSymbol: string;
  symbol: string;
}

export const EMPTY_LOT: LotRules = {
  minNotional: decimal(0),
  minQty: decimal(0),
  qtyStep: decimal(0),
};

type FundingRateInput = Partial<FundingRate> &
  Pick<FundingRate, 'exchange' | 'rawSymbol' | 'symbol'>;

export const createFundingRate = (input: FundingRateInput): FundingRate => ({
  contractSize: decimal(1),
  fundingRate: decimal(0),
  futuresLink: '',
  hasPredictedRate: false,
  indexPrice: decimal(0),
  intervalHours: DEFAULT_INTERVAL_HOURS,
  lot: EMPTY_LOT,
  markPrice: decimal(0),
  multiplier: decimal(1),
  nextFundingAt: null,
  predictedRate: decimal(0),
  ...input,
});

export const scaleLot = (lot: LotRules, factor: Decimal): LotRules => ({
  minNotional: lot.minNotional,
  minQty: lot.minQty.mul(factor),
  qtyStep: lot.qtyStep.mul(factor),
});
