import { PERCENT } from '../constants/units.js';
import {
  createFundingRate,
  DEFAULT_INTERVAL_HOURS,
  EMPTY_LOT,
  type FundingRate,
  scaleLot,
} from '../interfaces/exchange.js';
import type { OrderBook } from '../interfaces/order-book.js';
import { logger } from '../logger.js';
import { decimal } from '../utils/decimal.js';

import { atMillis, FuturesExchange, splitMultiplier } from './futures.js';
import { asDecimal, asFloat, asInt, asRecord, asRows, asString, levelsFrom } from './parsing.js';

const BASE = 'https://fapi.bitunix.com/api/v1/futures/market';

const FUNDING_URL = `${BASE}/funding_rate/batch`;
const PAIRS_URL = `${BASE}/trading_pairs`;
const DEPTH_URL = `${BASE}/depth?symbol={}&limit=50`;

const OPEN = 'OPEN';
const QUOTE = 'USDT';
const REQUEST_INTERVAL = 0.1;

const log = logger('api.bitunix');

export class BitunixFutures extends FuturesExchange {
  readonly name = 'Bitunix';
  readonly requestInterval = REQUEST_INTERVAL;

  async fetchFundingRates(): Promise<FundingRate[]> {
    const funding = await this.json(FUNDING_URL, undefined, true);
    const pairs = await this.pairs();
    const found: FundingRate[] = [];

    for (const row of asRows(asRecord(funding).data)) {
      const rawSymbol = asString(row.symbol);
      const pair = pairs.get(rawSymbol);

      if (!rawSymbol.endsWith(QUOTE)) {
        continue;
      }

      if (pairs.size > 0 && (!pair || pair.symbolStatus !== OPEN || pair.quote !== QUOTE)) {
        continue;
      }

      const [symbol, multiplier] = splitMultiplier(rawSymbol);
      const lot = pair
        ? {
            // Bitunix publishes a minimum base quantity but no minimum notional.
            minNotional: decimal(0),
            minQty: asDecimal(pair.minTradeVolume),
            qtyStep: decimal(10).pow(-asInt(pair.basePrecision)),
          }
        : EMPTY_LOT;

      found.push(
        createFundingRate({
          exchange: this.name,
          fundingRate: asDecimal(row.fundingRate).mul(PERCENT),
          futuresLink: `https://www.bitunix.com/contract-trade/${rawSymbol}`,
          indexPrice: asDecimal(row.indexPrice),
          intervalHours: asInt(row.fundingInterval) || DEFAULT_INTERVAL_HOURS,
          lot: scaleLot(lot, multiplier),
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
    const payload = await this.json(DEPTH_URL.replace('{}', rawSymbol));
    const data = asRecord(asRecord(payload).data);

    return this.book(
      {
        asks: levelsFrom(data.asks),
        bids: levelsFrom(data.bids),
      },
      rawSymbol
    );
  }

  private async pairs(): Promise<Map<string, Record<string, unknown>>> {
    let payload: unknown;

    try {
      payload = await this.json(PAIRS_URL, undefined, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      log.warn(`${this.name}: параметры пар недоступны: ${message}`);

      return new Map();
    }

    return new Map(asRows(asRecord(payload).data).map((pair) => [asString(pair.symbol), pair]));
  }
}
