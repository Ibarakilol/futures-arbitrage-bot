import type { Decimal } from 'decimal.js';

import type { OrderBookFetcher } from '../api/base.js';
import { fetchMany } from '../api/fetch.js';
import { bookKeyOf } from '../api/order-book.js';
import { PERCENT } from '../constants/units.js';
import type { FundingRate } from '../interfaces/exchange.js';
import type { EnrichedFuturesOpportunity, FuturesOpportunity } from '../interfaces/futures.js';
import type { BookKey, OrderBook } from '../interfaces/order-book.js';
import { decimal, minDecimal } from '../utils/decimal.js';

import {
  executionPriceForUsd,
  matchedLot,
  refuseReason,
  usdDepth,
  type UsdExecution,
} from './execution.js';
import { buildFuturesOpportunity, clampLeverage, findFuturesArbitrages } from './funding.js';
import type { FundingMarket } from './market.js';
import type { ExchangeRoles } from './roles.js';

export const TOP_N = 10;
const DISCOVERY_LIMIT = 50;

const MIN_VOLUME = decimal(10);

export const KEY_PARTS = 3;

interface EntryExitPrices {
  entryBuy: UsdExecution;
  entrySell: UsdExecution;
  exitBuy: UsdExecution;
  exitSell: UsdExecution;
}

export type OpportunityLink = [string, string];

export const opportunityKey = (opportunity: FuturesOpportunity): string =>
  `${opportunity.symbol}:${opportunity.buy.exchange}:${opportunity.sell.exchange}`;

const entryExitPrices = (
  buyBook: OrderBook,
  sellBook: OrderBook,
  opportunity: FuturesOpportunity
): EntryExitPrices | null => {
  const volume = opportunity.volumePerExchange;
  const buySize = opportunity.buy.contractSize;
  const sellSize = opportunity.sell.contractSize;
  const entryBuy = executionPriceForUsd(buyBook.asks, buySize, volume);
  const entrySell = executionPriceForUsd(sellBook.bids, sellSize, volume);
  const exitSell = executionPriceForUsd(buyBook.bids, buySize, volume);
  const exitBuy = executionPriceForUsd(sellBook.asks, sellSize, volume);

  if (![entryBuy, entrySell, exitSell, exitBuy].every((fill) => fill.ok)) {
    return null;
  }

  return { entryBuy, entrySell, exitBuy, exitSell };
};

// Both legs get the same coin quantity, not the same USD volume.
export const matchedQty = (volume: Decimal, longPrice: Decimal, shortPrice: Decimal): Decimal => {
  if (longPrice.lte(0) || shortPrice.lte(0)) {
    return decimal(0);
  }

  return minDecimal(volume.div(longPrice), volume.div(shortPrice));
};

// The entry volume is a cap: a thinner book shrinks the trade instead of dropping it.
export const usableVolume = (
  buyBook: OrderBook,
  sellBook: OrderBook,
  opportunity: FuturesOpportunity
): Decimal => {
  const buySize = opportunity.buy.contractSize;
  const sellSize = opportunity.sell.contractSize;

  return minDecimal(
    opportunity.volumePerExchange,
    usdDepth(buyBook.asks, buySize),
    usdDepth(sellBook.bids, sellSize),
    usdDepth(buyBook.bids, buySize),
    usdDepth(sellBook.asks, sellSize)
  );
};

export const enrich = (
  opportunity: FuturesOpportunity,
  buyBook: OrderBook,
  sellBook: OrderBook,
  marginLimit?: Decimal
): EnrichedFuturesOpportunity | null => {
  let volume = usableVolume(buyBook, sellBook, opportunity);

  if (
    volume.lt(MIN_VOLUME) ||
    (marginLimit !== undefined && (marginLimit.lte(0) || !marginLimit.isFinite()))
  ) {
    return null;
  }

  let effective = opportunity;

  if (volume.lt(opportunity.volumePerExchange)) {
    effective = buildFuturesOpportunity(
      opportunity.symbol,
      opportunity.buy,
      opportunity.sell,
      volume
    );
  }

  const prices = entryExitPrices(buyBook, sellBook, effective);

  if (!prices) {
    return null;
  }

  const entryBuy = prices.entryBuy.price;
  const entrySell = prices.entrySell.price;
  const exitBuy = prices.exitBuy.price;
  const exitSell = prices.exitSell.price;

  volume = effective.volumePerExchange;

  const qty = matchedLot(
    matchedQty(volume, entryBuy, entrySell),
    effective.buy.lot,
    effective.sell.lot
  );

  if (
    refuseReason(effective.buy.lot, qty, entryBuy) ||
    refuseReason(effective.sell.lot, qty, entrySell)
  ) {
    return null;
  }

  return {
    entrySpread: entrySell.sub(entryBuy).div(entryBuy).mul(PERCENT),
    exitSpread: exitSell.sub(exitBuy).div(exitBuy).mul(PERCENT),
    key: opportunityKey(effective),
    longEntryPrice: entryBuy,
    longLevels: prices.entryBuy.levels,
    longPriceHigh: prices.entryBuy.lastPrice,
    longPriceLow: prices.entryBuy.bestPrice,
    matchedQty: qty,
    netProfit: effective.firstTickProfit.sub(effective.roundTripFees),
    opportunity: effective,
    shortEntryPrice: entrySell,
    shortLevels: prices.entrySell.levels,
    shortPriceHigh: prices.entrySell.bestPrice,
    shortPriceLow: prices.entrySell.lastPrice,
  };
};

export class FuturesScanner {
  readonly market: FundingMarket;
  excluded: ((exchange: string, symbol: string) => boolean) | null = null;
  leverage: number;
  roles: ExchangeRoles | null = null;
  volume: Decimal;
  private readonly orderBooks: Map<string, OrderBookFetcher>;
  private readonly topN: number;
  private cached: EnrichedFuturesOpportunity[] = [];
  private isReady = false;
  private pinned: string[] = [];
  private pinnedItems = new Map<string, EnrichedFuturesOpportunity | null>();

  constructor(
    topN: number,
    volume: Decimal,
    leverage: number,
    market: FundingMarket,
    orderBooks?: Map<string, OrderBookFetcher>
  ) {
    this.topN = topN;
    this.market = market;
    this.orderBooks = orderBooks ?? market.books;
    this.volume = volume;
    this.leverage = clampLeverage(leverage);
  }

  get ready(): boolean {
    return this.isReady;
  }

  setVolume(volume: Decimal): void {
    this.volume = volume;
  }

  setLeverage(leverage: number): void {
    this.leverage = clampLeverage(leverage);
  }

  rates(): Map<string, FundingRate[]> {
    return this.market.rates(this.excluded ?? undefined);
  }

  cachedOpportunities(): EnrichedFuturesOpportunity[] {
    return [...this.cached];
  }

  pinnedOpportunities(): [string, EnrichedFuturesOpportunity | null][] {
    return this.pinned.map((key) => [key, this.pinnedItems.get(key) ?? null]);
  }

  setPinned(keys: string[]): void {
    this.pinned = [...new Set(keys)];
    this.pinnedItems = new Map(this.pinned.map((key) => [key, this.pinnedItems.get(key) ?? null]));
  }

  pin(key: string): void {
    if (this.pinned.includes(key)) {
      return;
    }

    this.pinned.push(key);
    this.pinnedItems.set(key, this.cached.find((item) => item.key === key) ?? null);
    this.cached = this.cached.filter((item) => item.key !== key);
  }

  unpin(key: string): void {
    if (!this.pinned.includes(key)) {
      return;
    }

    this.pinned = this.pinned.filter((pinned) => pinned !== key);

    const item = this.pinnedItems.get(key) ?? null;

    this.pinnedItems.delete(key);

    if (item) {
      this.cached = [...this.cached, item]
        .sort((first, second) => second.netProfit.cmp(first.netProfit))
        .slice(0, this.topN);
    }
  }

  async topOpportunities(): Promise<EnrichedFuturesOpportunity[]> {
    const candidates = this.candidates();
    const wanted = new Map<string, FuturesOpportunity>(
      this.pinnedCandidates().map((opportunity) => [opportunityKey(opportunity), opportunity])
    );

    for (const opportunity of candidates) {
      wanted.set(opportunityKey(opportunity), opportunity);
    }

    const keys: BookKey[] = [];

    for (const opportunity of wanted.values()) {
      keys.push({
        exchange: opportunity.buy.exchange,
        rawSymbol: opportunity.buy.rawSymbol,
      });
      keys.push({
        exchange: opportunity.sell.exchange,
        rawSymbol: opportunity.sell.rawSymbol,
      });
    }

    const books = await fetchMany(this.orderBooks, keys);
    const enriched = new Map<string, EnrichedFuturesOpportunity>();

    for (const [key, opportunity] of wanted) {
      const buyKey = {
        exchange: opportunity.buy.exchange,
        rawSymbol: opportunity.buy.rawSymbol,
      };
      const sellKey = {
        exchange: opportunity.sell.exchange,
        rawSymbol: opportunity.sell.rawSymbol,
      };
      const buyBook = books.get(bookKeyOf(buyKey));
      const sellBook = books.get(bookKeyOf(sellKey));

      if (!buyBook || !sellBook) {
        continue;
      }

      const item = enrich(opportunity, buyBook, sellBook, this.volume);

      if (item) {
        enriched.set(key, item);
      }
    }

    const ranked = [...enriched]
      .filter(([key]) => !this.pinned.includes(key))
      .map(([, item]) => item)
      .sort((first, second) => second.netProfit.cmp(first.netProfit));

    this.cached = ranked.slice(0, this.topN);
    this.pinnedItems = new Map(this.pinned.map((key) => [key, enriched.get(key) ?? null]));
    this.isReady = true;

    return this.cached;
  }

  private candidates(): FuturesOpportunity[] {
    const found = findFuturesArbitrages(
      this.rates(),
      this.volume,
      this.leverage,
      this.roles ?? undefined
    );

    return found.slice(0, Math.max(this.topN, DISCOVERY_LIMIT));
  }

  // A pinned pair is rebuilt from the current rates even when it left the top or no longer passes the filters.
  private pinnedCandidates(): FuturesOpportunity[] {
    const rates = this.rates();
    const found: FuturesOpportunity[] = [];

    for (const key of this.pinned) {
      const [symbol, buyExchange, sellExchange] = key.split(':');

      if (!symbol || !buyExchange || !sellExchange) {
        continue;
      }

      const byExchange = new Map((rates.get(symbol) ?? []).map((rate) => [rate.exchange, rate]));
      const buy = byExchange.get(buyExchange);
      const sell = byExchange.get(sellExchange);

      if (buy && sell) {
        found.push(buildFuturesOpportunity(symbol, buy, sell, this.volume.mul(this.leverage)));
      }
    }

    return found;
  }
}

const linkKey = (exchange: string, symbol: string): string => `${exchange}\u0000${symbol}`;

export const opportunityLinks = (items: EnrichedFuturesOpportunity[]): OpportunityLink[] =>
  items.map((item) => [
    linkKey(item.opportunity.buy.exchange, item.opportunity.symbol),
    linkKey(item.opportunity.sell.exchange, item.opportunity.symbol),
  ]);
