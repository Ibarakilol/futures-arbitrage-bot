import type { Decimal } from 'decimal.js';

import { PERCENT } from '../constants/units.js';
import {
  createFundingRate,
  DEFAULT_INTERVAL_HOURS,
  type FundingRate,
  scaleLot,
} from '../interfaces/exchange.js';
import type { OrderBook } from '../interfaces/order-book.js';
import { decimal } from '../utils/decimal.js';
import { logger } from '../utils/logger.js';

import { atMillis, FuturesExchange, splitMultiplier } from './futures.js';
import { asDecimal, asFloat, asInt, asRecord, asRows, asString, levelsFrom } from './parsing.js';

const BASE = 'https://futures.ourbit.com/api/v1/contract';

const FUNDING_URL = `${BASE}/funding_rate`;
const DETAIL_URL = `${BASE}/detail`;
const TICKER_URL = `${BASE}/ticker`;
const DEPTH_URL = `${BASE}/depth/{}`;

const QUOTE_SUFFIX = '_USDT';
const BUSY_CODE = 510;
const REQUEST_INTERVAL = 0.2;

const positiveOrOne = (value: unknown): Decimal => {
  const parsed = asDecimal(value);

  return parsed.isZero() ? decimal(1) : parsed;
};

const log = logger('api.ourbit');

export class OurbitFutures extends FuturesExchange {
  readonly busyCodes = new Set([BUSY_CODE]);
  readonly name = 'Ourbit';
  readonly requestInterval = REQUEST_INTERVAL;

  async fetchFundingRates(): Promise<FundingRate[]> {
    const payload = await this.json(FUNDING_URL, undefined, true);
    const prices = await this.prices();
    const contracts = await this.contracts();

    return asRows(asRecord(payload).data)
      .filter((item) => asString(item.symbol).endsWith(QUOTE_SUFFIX))
      .map((item) => {
        const rawSymbol = asString(item.symbol);

        return this.rate(item, prices.get(rawSymbol) ?? {}, contracts.get(rawSymbol) ?? {});
      });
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

  private async rows(url: string, what: string): Promise<Record<string, unknown>[]> {
    let payload: unknown;

    try {
      payload = await this.json(url, undefined, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      log.warn(`${this.name}: ${what} недоступны: ${message}`);

      return [];
    }

    return asRows(asRecord(payload).data);
  }

  private async prices(): Promise<Map<string, Record<string, unknown>>> {
    return new Map(
      (await this.rows(TICKER_URL, 'цены')).map((item) => [asString(item.symbol), item])
    );
  }

  private async contracts(): Promise<Map<string, Record<string, unknown>>> {
    return new Map(
      (await this.rows(DETAIL_URL, 'параметры контрактов')).map((item) => [
        asString(item.symbol),
        item,
      ])
    );
  }

  private rate(
    item: Record<string, unknown>,
    price: Record<string, unknown>,
    contract: Record<string, unknown>
  ): FundingRate {
    const rawSymbol = asString(item.symbol);
    const [symbol, multiplier] = splitMultiplier(rawSymbol.replace(/_/g, ''));
    const contractSize = positiveOrOne(contract.contractSize);

    return createFundingRate({
      contractSize,
      exchange: this.name,
      fundingRate: asDecimal(item.fundingRate).mul(PERCENT),
      futuresLink: `https://futures.ourbit.com/exchange/${rawSymbol}`,
      indexPrice: asDecimal(price.indexPrice),
      intervalHours: asInt(item.collectCycle) || DEFAULT_INTERVAL_HOURS,
      lot: scaleLot(
        {
          minNotional: decimal(0),
          minQty: contractSize.mul(positiveOrOne(contract.minVol)),
          qtyStep: contractSize.mul(positiveOrOne(contract.volUnit)),
        },
        multiplier
      ),
      markPrice: asDecimal(price.fairPrice),
      multiplier,
      nextFundingAt: atMillis(asFloat(item.nextSettleTime)),
      rawSymbol,
      symbol,
    });
  }
}
