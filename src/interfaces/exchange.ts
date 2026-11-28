export const DEFAULT_INTERVAL_HOURS = 8;

export interface LotRules {
  minNotional: number;
  minQty: number;
  qtyStep: number;
}

export interface FundingRate {
  contractSize: number;
  exchange: string;
  fundingRate: number;
  futuresLink: string;
  hasPredictedRate: boolean;
  indexPrice: number;
  intervalHours: number;
  lot: LotRules;
  markPrice: number;
  multiplier: number;
  nextFundingAt: Date | null;
  predictedRate: number;
  rawSymbol: string;
  symbol: string;
}

export const EMPTY_LOT: LotRules = {
  minNotional: 0,
  minQty: 0,
  qtyStep: 0,
};

type FundingRateInput = Partial<FundingRate> &
  Pick<FundingRate, 'exchange' | 'rawSymbol' | 'symbol'>;

export const createFundingRate = (input: FundingRateInput): FundingRate => ({
  contractSize: 1,
  fundingRate: 0,
  futuresLink: '',
  hasPredictedRate: false,
  indexPrice: 0,
  intervalHours: DEFAULT_INTERVAL_HOURS,
  lot: EMPTY_LOT,
  markPrice: 0,
  multiplier: 1,
  nextFundingAt: null,
  predictedRate: 0,
  ...input,
});

export const scaleLot = (lot: LotRules, factor: number): LotRules => ({
  minNotional: lot.minNotional,
  minQty: lot.minQty * factor,
  qtyStep: lot.qtyStep * factor,
});
