import type { Decimal } from 'decimal.js';

import type { FundingRate } from '../interfaces/exchange.js';
import type { OrderBook, OrderBookLevel } from '../interfaces/order-book.js';
import { decimal } from '../utils/decimal.js';

import { Exchange, type OrderBookFetcher } from './base.js';

const MULTIPLIER_PREFIX = /^1(0+)/;

export interface FundingFetcher extends OrderBookFetcher {
  fetchFundingRates(): Promise<FundingRate[]>;
}

export const realPrice = (price: Decimal, multiplier: Decimal): Decimal =>
  multiplier.gt(0) ? price.div(multiplier) : price;

export const splitMultiplier = (symbol: string): [string, Decimal] => {
  const match = MULTIPLIER_PREFIX.exec(symbol);

  if (match === null) {
    return [symbol, decimal(1)];
  }

  return [symbol.slice(match[0].length), decimal(match[0])];
};

export const atMillis = (millis: number): Date | null => (millis > 0 ? new Date(millis) : null);

const rescaled = (levels: OrderBookLevel[], multiplier: Decimal): OrderBookLevel[] =>
  levels.map((level) => ({
    price: realPrice(level.price, multiplier),
    qty: level.qty.mul(multiplier),
  }));

// A multiplied symbol quotes its price and counts its quantity per unit of the prefix token, so the book
// is converted to the real coin: the price shrinks and the quantity grows by the same factor.
export const normalizedBook = (book: OrderBook, multiplier: Decimal): OrderBook => {
  if (multiplier.lte(1)) {
    return book;
  }

  return {
    asks: rescaled(book.asks, multiplier),
    bids: rescaled(book.bids, multiplier),
  };
};

export abstract class FuturesExchange extends Exchange implements FundingFetcher {
  abstract fetchFundingRates(): Promise<FundingRate[]>;

  abstract fetchOrderBook(rawSymbol: string): Promise<OrderBook>;

  protected book(book: OrderBook, rawSymbol: string): OrderBook {
    const [, multiplier] = splitMultiplier(rawSymbol);

    return normalizedBook(book, multiplier);
  }
}
