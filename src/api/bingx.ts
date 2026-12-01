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
import { decimal } from '../utils/decimal.js';
import { logger } from '../utils/logger.js';

import { atMillis, FuturesExchange, splitMultiplier } from './futures.js';
import { asDecimal, asFloat, asInt, asRecord, asRows, asString, levelsFrom } from './parsing.js';

const PREMIUM_INDEX_URL = 'https://open-api.bingx.com/openApi/swap/v2/quote/premiumIndex';
const DEPTH_URL = 'https://open-api.bingx.com/openApi/swap/v2/quote/depth?symbol={}&limit=20';
const CONTRACTS_URL = 'https://open-api.bingx.com/openApi/swap/v2/quote/contracts';

const DECIMAL_BASE = decimal(10);
const QUOTE = 'USDT';

const log = logger('api.bingx');

export class BingXFutures extends FuturesExchange {
  readonly name = 'BingX';

  async fetchFundingRates(): Promise<FundingRate[]> {
    const payload = await this.json(PREMIUM_INDEX_URL, undefined, true);
    const lots = await this.lots();

    return asRows(asRecord(payload).data)
      .filter((item) => asString(item.symbol).endsWith(`-${QUOTE}`))
      .map((item) => this.rate(item, lots.get(asString(item.symbol)) ?? EMPTY_LOT));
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

  private rate(item: Record<string, unknown>, lot: LotRules): FundingRate {
    const rawSymbol = asString(item.symbol);
    const quoteSymbol = `${rawSymbol.split('-')[0]}${QUOTE}`;
    const [symbol, multiplier] = splitMultiplier(quoteSymbol);

    return createFundingRate({
      exchange: this.name,
      fundingRate: asDecimal(item.lastFundingRate).mul(PERCENT),
      futuresLink: this.link(quoteSymbol),
      indexPrice: asDecimal(item.indexPrice),
      intervalHours: asInt(item.fundingIntervalHours) || DEFAULT_INTERVAL_HOURS,
      lot: scaleLot(lot, multiplier),
      markPrice: asDecimal(item.markPrice),
      multiplier,
      nextFundingAt: atMillis(asFloat(item.nextFundingTime)),
      rawSymbol,
      symbol,
    });
  }

  private link(symbol: string): string {
    const coin = symbol.endsWith(QUOTE) ? symbol.slice(0, -QUOTE.length) : symbol;

    return `https://bingx.com/en/perpetual/${coin}-${QUOTE}`;
  }

  private async lots(): Promise<Map<string, LotRules>> {
    let payload: unknown;

    try {
      payload = await this.json(CONTRACTS_URL, undefined, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      log.warn(`${this.name}: правила лотов недоступны: ${message}`);

      return new Map();
    }

    return new Map(
      asRows(asRecord(payload).data).map((item) => [
        asString(item.symbol),
        {
          minNotional: asDecimal(item.tradeMinUSDT),
          minQty: asDecimal(item.tradeMinQuantity),
          qtyStep: DECIMAL_BASE.pow(-asInt(item.quantityPrecision)),
        },
      ])
    );
  }
}
