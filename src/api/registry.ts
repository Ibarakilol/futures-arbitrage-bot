import { BinanceFutures } from './binance.js';
import { BingXFutures } from './bingx.js';
import { BitunixFutures } from './bitunix.js';
import { BybitFutures } from './bybit.js';
import type { FundingFetcher } from './futures.js';
import type { Http } from './http-client.js';
import { OurbitFutures } from './ourbit.js';

const FUTURES_EXCHANGES: readonly (new (client: Http) => FundingFetcher)[] = [
  BinanceFutures,
  BingXFutures,
  BitunixFutures,
  BybitFutures,
  OurbitFutures,
];

export const allFundingFetchers = (client: Http): FundingFetcher[] =>
  FUTURES_EXCHANGES.map((Exchange) => new Exchange(client));
