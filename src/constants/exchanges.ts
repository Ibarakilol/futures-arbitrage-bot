export const DEFAULT_EXCHANGES: ReadonlySet<string> = new Set([
  'Binance',
  'BingX',
  'Bybit',
  'Ourbit',
]);

export const PROXY_EXCHANGES: ReadonlySet<string> = new Set(['Binance', 'BingX', 'Bybit']);

export const FUTURES_TAKER_FEES: Readonly<Record<string, number>> = {
  Binance: 0.05,
  BingX: 0.05,
  Bybit: 0.055,
  Ourbit: 0.02,
};

export const DEFAULT_FUTURES_TAKER_FEE = 0.05;

export const SHARED_USER_ID = 0;

export const futuresTakerFee = (exchange: string): number =>
  FUTURES_TAKER_FEES[exchange] ?? DEFAULT_FUTURES_TAKER_FEE;
