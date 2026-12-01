import type { OrderBookFetcher } from '../api/base.js';
import { sharedBooks } from '../api/books.js';
import { ExchangeFeed } from '../api/feed.js';
import type { FundingFetcher } from '../api/futures.js';
import type { FundingRate } from '../interfaces/exchange.js';
import { createDeferred, type Deferred } from '../utils/deferred.js';
import { logger } from '../utils/logger.js';

const log = logger('futures.market');

export class FundingMarket {
  readonly books: Map<string, OrderBookFetcher>;
  readonly feed = new ExchangeFeed<FundingRate>();
  readonly fetchers: FundingFetcher[];
  readonly warmedUp: Deferred = createDeferred();
  ready = false;

  constructor(fetchers: FundingFetcher[], bookTtl = 0) {
    this.fetchers = fetchers;
    this.books = sharedBooks(new Map(fetchers.map((fetcher) => [fetcher.name, fetcher])), bookTtl);
  }

  get errors(): string[] {
    return [...this.feed.failures.keys()].sort();
  }

  get names(): Set<string> {
    return new Set(this.fetchers.map((fetcher) => fetcher.name));
  }

  updateExchangeData(exchange: string, rates: FundingRate[], error: unknown): void {
    this.feed.update(exchange, rates, error);
    this.ready = true;
  }

  rates(excluded?: (exchange: string, symbol: string) => boolean): Map<string, FundingRate[]> {
    const grouped = this.feed.bySymbol((rate) => rate.symbol);

    if (!excluded) {
      return grouped;
    }

    const kept = new Map<string, FundingRate[]>();

    for (const [symbol, rates] of grouped) {
      const allowed = rates.filter((rate) => !excluded(rate.exchange, rate.symbol));

      if (allowed.length > 0) {
        kept.set(symbol, allowed);
      }
    }

    return kept;
  }

  async refreshRates(): Promise<void> {
    const started = performance.now();

    await Promise.all(this.fetchers.map((fetcher) => this.refreshRatesOf(fetcher)));

    const symbols = this.rates();
    const pairs = [...symbols.values()].filter((rates) => rates.length > 1).length;

    log.info(
      `фьючерсы (${((performance.now() - started) / 1000).toFixed(1)}с): монет ${symbols.size}, из них на двух биржах и больше: ${pairs}`
    );

    if (this.ready) {
      this.warmedUp.resolve();
    }
  }

  private async refreshRatesOf(fetcher: FundingFetcher): Promise<void> {
    let rates: FundingRate[];

    try {
      rates = await fetcher.fetchFundingRates();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      log.warn(`ошибка получения ставок ${fetcher.name}: ${message}`);
      this.updateExchangeData(fetcher.name, [], error);

      return;
    }

    this.updateExchangeData(fetcher.name, rates, null);
  }
}
