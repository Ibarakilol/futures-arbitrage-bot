import type { OrderBook } from '../interfaces/order-book.js';

import type { OrderBookFetcher } from './base.js';
import { Pace } from './fetch.js';

const PRUNE_ABOVE = 512;

interface CacheEntry {
  at: number;
  request: Promise<OrderBook>;
}

export class SharedBooks implements OrderBookFetcher {
  readonly name: string;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly fetcher: OrderBookFetcher;
  private readonly pace: Pace;
  private readonly ttl: number;

  constructor(fetcher: OrderBookFetcher, ttl: number) {
    this.name = fetcher.name;
    this.fetcher = fetcher;
    this.pace = new Pace(fetcher.requestInterval ?? 0);
    this.ttl = ttl;
  }

  fetchOrderBook(rawSymbol: string): Promise<OrderBook> {
    const now = performance.now() / 1000;
    let entry = this.cache.get(rawSymbol);

    if (!entry || now - entry.at >= this.ttl) {
      const request = this.fetch(rawSymbol);

      request.catch(() => undefined);
      entry = { at: now, request };
      this.cache.set(rawSymbol, entry);
      this.prune(now);
    }

    return entry.request;
  }

  private async fetch(rawSymbol: string): Promise<OrderBook> {
    await this.pace.slot();

    return this.fetcher.fetchOrderBook(rawSymbol);
  }

  private prune(now: number): void {
    if (this.cache.size <= PRUNE_ABOVE) {
      return;
    }

    for (const [symbol, entry] of this.cache) {
      if (now - entry.at >= this.ttl) {
        this.cache.delete(symbol);
      }
    }
  }
}

export const sharedBooks = (
  orderBooks: Map<string, OrderBookFetcher>,
  ttl: number
): Map<string, OrderBookFetcher> =>
  new Map([...orderBooks].map(([name, fetcher]) => [name, new SharedBooks(fetcher, ttl)]));
