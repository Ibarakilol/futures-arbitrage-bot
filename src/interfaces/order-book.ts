import type { Decimal } from 'decimal.js';

export interface BookKey {
  exchange: string;
  rawSymbol: string;
}

export interface OrderBookLevel {
  price: Decimal;
  qty: Decimal;
}

export interface OrderBook {
  asks: OrderBookLevel[];
  bids: OrderBookLevel[];
}
