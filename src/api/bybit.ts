import { PERCENT } from '../constants/units.js';
import {
  createFundingRate,
  DEFAULT_INTERVAL_HOURS,
  type FundingRate,
  scaleLot,
} from '../interfaces/exchange.js';
import type { OrderBook } from '../interfaces/order-book.js';

import { atMillis, FuturesExchange, splitMultiplier } from './futures.js';
import { asDecimal, asFloat, asInt, asRecord, asRows, asString, levelsFrom } from './parsing.js';

const BASE = 'https://api.bybit.com';
const PAGE_LIMIT = 1000;
const MINUTES_PER_HOUR = 60;

export class BybitFutures extends FuturesExchange {
  readonly codeField = 'retCode';
  readonly errorField = 'retMsg';
  readonly name = 'Bybit';

  async fetchFundingRates(): Promise<FundingRate[]> {
    const payload = await this.json(`${BASE}/v5/market/tickers?category=linear`, undefined, true);
    const instruments = await this.instruments();
    const found: FundingRate[] = [];

    for (const row of asRows(asRecord(asRecord(payload).result).list)) {
      const rawSymbol = asString(row.symbol);
      const contract = instruments.get(rawSymbol) ?? {};

      if (
        !rawSymbol.endsWith('USDT') ||
        contract.contractType !== 'LinearPerpetual' ||
        contract.status !== 'Trading'
      ) {
        continue;
      }

      const [symbol, multiplier] = splitMultiplier(rawSymbol);
      const lot = asRecord(contract.lotSizeFilter);

      found.push(
        createFundingRate({
          exchange: this.name,
          fundingRate: asDecimal(row.fundingRate).mul(PERCENT),
          futuresLink: `https://www.bybit.com/trade/usdt/${rawSymbol}`,
          indexPrice: asDecimal(row.indexPrice),
          intervalHours:
            Math.floor(asInt(contract.fundingInterval) / MINUTES_PER_HOUR) ||
            DEFAULT_INTERVAL_HOURS,
          lot: scaleLot(
            {
              minNotional: asDecimal(lot.minNotionalValue),
              minQty: asDecimal(lot.minOrderQty),
              qtyStep: asDecimal(lot.qtyStep),
            },
            multiplier
          ),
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
    const payload = await this.json(
      `${BASE}/v5/market/orderbook?category=linear&symbol=${rawSymbol}&limit=25`
    );
    const data = asRecord(asRecord(payload).result);

    return this.book(
      {
        asks: levelsFrom(data.a),
        bids: levelsFrom(data.b),
      },
      rawSymbol
    );
  }

  private async instruments(): Promise<Map<string, Record<string, unknown>>> {
    const found = new Map<string, Record<string, unknown>>();
    let cursor = '';

    while (true) {
      const suffix = cursor ? `&cursor=${cursor}` : '';
      const payload = await this.json(
        `${BASE}/v5/market/instruments-info?category=linear&limit=${PAGE_LIMIT}${suffix}`,
        undefined,
        true
      );
      const result = asRecord(asRecord(payload).result);

      for (const row of asRows(result.list)) {
        found.set(asString(row.symbol), row);
      }

      cursor = asString(result.nextPageCursor);

      if (!cursor) {
        return found;
      }
    }
  }
}
