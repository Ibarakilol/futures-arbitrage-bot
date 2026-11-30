import type { Decimal } from 'decimal.js';

import { decimal } from '../utils/decimal.js';

export const DEFAULT_EXCHANGES: ReadonlySet<string> = new Set([
  'Binance',
  'BingX',
  'Bitunix',
  'Bybit',
  'Ourbit',
]);

export const PROXY_EXCHANGES: ReadonlySet<string> = new Set(['Binance', 'BingX', 'Bybit']);

export const FUTURES_TAKER_FEES: Readonly<Record<string, Decimal>> = {
  Binance: decimal('0.05'),
  BingX: decimal('0.05'),
  Bitunix: decimal('0.06'),
  Bybit: decimal('0.055'),
  Ourbit: decimal('0.02'),
};

export const DEFAULT_FUTURES_TAKER_FEE = decimal('0.05');

export const SHARED_USER_ID = 0;

export const futuresTakerFee = (exchange: string): Decimal =>
  FUTURES_TAKER_FEES[exchange] ?? DEFAULT_FUTURES_TAKER_FEE;
