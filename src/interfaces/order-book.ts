export interface BookKey {
  exchange: string;
  rawSymbol: string;
}

export interface OrderBookLevel {
  price: number;
  qty: number;
}

export interface OrderBook {
  asks: OrderBookLevel[];
  bids: OrderBookLevel[];
}
