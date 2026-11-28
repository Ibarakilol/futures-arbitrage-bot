import type { FundingRate } from '../interfaces/exchange.js';
import type { OrderBook, OrderBookLevel } from '../interfaces/order-book.js';

import { Exchange, type OrderBookFetcher } from './base.js';

const MULTIPLIER_PREFIX = /^1(0+)/;

export interface FundingFetcher extends OrderBookFetcher {
  fetchFundingRates(): Promise<FundingRate[]>;
}

export const realPrice = (price: number, multiplier: number): number =>
  multiplier > 0 ? price / multiplier : price;

export const splitMultiplier = (symbol: string): [string, number] => {
  const match = MULTIPLIER_PREFIX.exec(symbol);

  if (match === null) {
    return [symbol, 1];
  }

  return [symbol.slice(match[0].length), Number(match[0])];
};

export const atMillis = (millis: number): Date | null => (millis > 0 ? new Date(millis) : null);

const rescaled = (levels: OrderBookLevel[], multiplier: number): OrderBookLevel[] =>
  levels.map((level) => ({
    price: realPrice(level.price, multiplier),
    qty: level.qty * multiplier,
  }));

// A multiplied symbol quotes its price and counts its quantity per unit of the prefix token, so the book
// is converted to the real coin: the price shrinks and the quantity grows by the same factor.
export const normalizedBook = (book: OrderBook, multiplier: number): OrderBook => {
  if (multiplier <= 1) {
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
