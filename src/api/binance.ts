import { PERCENT } from '../constants/units.js';
import {
  createFundingRate,
  DEFAULT_INTERVAL_HOURS,
  EMPTY_LOT,
  type FundingRate,
  type LotRules,
  scaleLot,
} from '../interfaces/exchange.js';
import type { OrderBook } from '../interfaces/order-book.js';
import { logger } from '../utils/logger.js';

import { atMillis, FuturesExchange, splitMultiplier } from './futures.js';
import { asDecimal, asFloat, asInt, asRecord, asRows, asString, levelsFrom } from './parsing.js';

const BASE = 'https://fapi.binance.com';

const TRADING = 'TRADING';

const log = logger('api.binance');

export class BinanceFutures extends FuturesExchange {
  readonly name = 'Binance';
  readonly okCode: unknown = null;

  async fetchFundingRates(): Promise<FundingRate[]> {
    const premiums = await this.json(`${BASE}/fapi/v1/premiumIndex`, undefined, true);
    const adjustments = await this.json(`${BASE}/fapi/v1/fundingInfo`, undefined, true);
    const lots = await this.lots();
    const intervals = new Map(
      asRows(adjustments).map((row) => [asString(row.symbol), asInt(row.fundingIntervalHours)])
    );
    const found: FundingRate[] = [];

    for (const row of asRows(premiums)) {
      const rawSymbol = asString(row.symbol);

      if (!rawSymbol.endsWith('USDT') || (lots.size > 0 && !lots.has(rawSymbol))) {
        continue;
      }

      const [symbol, multiplier] = splitMultiplier(rawSymbol);

      found.push(
        createFundingRate({
          exchange: this.name,
          fundingRate: asDecimal(row.lastFundingRate).mul(PERCENT),
          futuresLink: `https://www.binance.com/en/futures/${rawSymbol}`,
          indexPrice: asDecimal(row.indexPrice),
          intervalHours: intervals.get(rawSymbol) ?? DEFAULT_INTERVAL_HOURS,
          lot: scaleLot(lots.get(rawSymbol) ?? EMPTY_LOT, multiplier),
          markPrice: asDecimal(row.markPrice),
          multiplier,
          nextFundingAt: atMillis(asFloat(row.nextFundingTime)),
          rawSymbol,
          symbol,
        })
      );
    }

    return found;
  }

  async fetchOrderBook(rawSymbol: string): Promise<OrderBook> {
    const payload = await this.json(`${BASE}/fapi/v1/depth?symbol=${rawSymbol}&limit=20`);
    const data = asRecord(payload);

    return this.book(
      {
        asks: levelsFrom(data.asks),
        bids: levelsFrom(data.bids),
      },
      rawSymbol
    );
  }

  private async lots(): Promise<Map<string, LotRules>> {
    let payload: unknown;

    try {
      payload = await this.json(`${BASE}/fapi/v1/exchangeInfo`, undefined, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      log.warn(`${this.name}: правила лотов недоступны: ${message}`);

      return new Map();
    }

    const found = new Map<string, LotRules>();

    for (const item of asRows(asRecord(payload).symbols)) {
      if (item.status !== TRADING) {
        continue;
      }

      const filters = new Map(asRows(item.filters).map((row) => [asString(row.filterType), row]));
      const marketLot = filters.get('MARKET_LOT_SIZE');
      let lot =
        marketLot && Object.keys(marketLot).length > 0
          ? marketLot
          : (filters.get('LOT_SIZE') ?? {});

      if (asDecimal(lot.stepSize).lte(0)) {
        lot = filters.get('LOT_SIZE') ?? lot;
      }

      found.set(asString(item.symbol), {
        minNotional: asDecimal(asRecord(filters.get('MIN_NOTIONAL')).notional),
        minQty: asDecimal(lot.minQty),
        qtyStep: asDecimal(lot.stepSize),
      });
    }

    return found;
  }
}
