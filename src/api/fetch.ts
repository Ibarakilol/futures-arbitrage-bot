import { setTimeout as delay } from 'node:timers/promises';

import type { BookKey, OrderBook } from '../interfaces/order-book.js';
import { logger } from '../utils/logger.js';

import type { OrderBookFetcher } from './base.js';
import { bookKeyOf } from './order-book.js';

const MAX_CONCURRENT_PER_EXCHANGE = 5;

const log = logger('api.fetch');

export class Semaphore {
  private active = 0;
  private readonly limit: number;
  private readonly waiting: (() => void)[] = [];

  constructor(limit: number) {
    this.limit = limit;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();

    try {
      return await task();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.limit) {
      this.active += 1;

      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      this.waiting.push(resolve);
    });
  }

  private release(): void {
    const next = this.waiting.shift();

    if (next) {
      next();

      return;
    }

    this.active -= 1;
  }
}

export class Pace {
  private readonly intervalMs: number;
  private nextAt = 0;

  constructor(intervalSeconds: number) {
    this.intervalMs = intervalSeconds * 1000;
  }

  async slot(): Promise<void> {
    if (this.intervalMs <= 0) {
      return;
    }

    const start = Math.max(performance.now(), this.nextAt);

    this.nextAt = start + this.intervalMs;

    const wait = start - performance.now();

    if (wait > 0) {
      await delay(wait);
    }
  }
}

export const fetchMany = async (
  fetchers: Map<string, OrderBookFetcher>,
  keys: BookKey[]
): Promise<Map<string, OrderBook>> => {
  const semaphores = new Map<string, Semaphore>();
  const paces = new Map(
    [...fetchers].map(([name, fetcher]) => [name, new Pace(fetcher.requestInterval ?? 0)])
  );
  const results = new Map<string, OrderBook>();

  const semaphoreFor = (exchange: string): Semaphore => {
    const existing = semaphores.get(exchange);

    if (existing) {
      return existing;
    }

    const created = new Semaphore(MAX_CONCURRENT_PER_EXCHANGE);

    semaphores.set(exchange, created);

    return created;
  };

  const fetch = async (key: BookKey): Promise<void> => {
    const pace = paces.get(key.exchange);
    const fetcher = fetchers.get(key.exchange);

    if (!pace || !fetcher) {
      return;
    }

    await pace.slot();

    await semaphoreFor(key.exchange).run(async () => {
      try {
        results.set(bookKeyOf(key), await fetcher.fetchOrderBook(key.rawSymbol));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        log.warn(`стакан ${key.exchange} ${key.rawSymbol}: ${message}`);
      }
    });
  };

  const unique = new Map<string, BookKey>();

  for (const key of keys) {
    if (fetchers.has(key.exchange)) {
      unique.set(bookKeyOf(key), key);
    }
  }

  await Promise.all([...unique.values()].map(fetch));

  return results;
};
