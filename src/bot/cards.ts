import type { Decimal } from 'decimal.js';

import { PERCENT } from '../constants/units.js';
import type { FundingRate } from '../interfaces/exchange.js';
import type { EnrichedFuturesOpportunity } from '../interfaces/futures.js';
import { slicePlan } from '../services/execution.js';
import { groupCards } from '../services/grouping.js';
import { opportunityLinks } from '../services/scanner.js';
import type { FuturesService } from '../services/service.js';

import {
  clock,
  duration,
  escapeHtml,
  everyHours,
  fee,
  percent,
  price,
  priceRange,
  times,
} from './formatting.js';

const PINNED_LABEL = '📌 Закреплена';
const PINNED_MARK = '📌';
const BEST_MARK = '★';
const MEMBER_MARK = '↳';
const QUOTE = 'USDT';
const TARGET_PERCENT = 70;

export interface Card {
  button: string;
  key: string;
  pinned: boolean;
  text: string;
}

const signedFixed = (value: Decimal, digits: number): string =>
  `${value.isNeg() ? '' : '+'}${value.toFixed(digits)}`;

const rate = (value: Decimal): string => `${signedFixed(value, 4)}%`;

const sidePrice = (value: Decimal, multiplier: Decimal): string =>
  price(multiplier.gt(1) ? value.div(multiplier) : value);

const eventLine = (
  amount: Decimal,
  at: Date | null,
  commission: Decimal,
  profit: Decimal
): string => {
  const payout = `Выплата: <b>$${signedFixed(amount, 2)}</b>`;
  const commissionLine = `Комиссии: <b>$${fee(commission)}</b>`;
  const net = `💰 Прибыль: <b>$${signedFixed(profit, 2)}</b>`;

  if (!at) {
    return `${payout}\n${commissionLine}\n${net}\nВыплаты ног не совпадают: на первом тике заплатит только одна`;
  }

  const left = (at.getTime() - Date.now()) / 1000;

  if (left <= 0) {
    return `${payout}\n${commissionLine}\n${net}\nОбновляем время выплаты`;
  }

  return `${payout} в ${clock(at)}, через ${duration(left)}\n${commissionLine}\n${net}`;
};

const positionLine = (parts: Decimal[], coin: string): string => {
  if (parts.length < 2) {
    return 'Позиция: одним ордером';
  }

  const groups: { count: number; size: string }[] = [];

  for (const part of parts) {
    const size = price(part);
    const last = groups.at(-1);

    if (last && last.size === size) {
      last.count += 1;
    } else {
      groups.push({ count: 1, size });
    }
  }

  const orders = groups
    .map((group) => `${times(group.count)} по <code>${group.size}</code>`)
    .join(', ');

  return `Позиция: ${orders} ${escapeHtml(coin)}`;
};

// Both legs hold equal coins, not equal money, so each shows its dollar value.
const leg = (
  title: string,
  marker: string,
  fundingRate: FundingRate,
  predicted: Decimal,
  tick: Decimal,
  coins: string,
  cost: Decimal,
  target: Decimal,
  range: string
): string => {
  const targetShare = cost.gt(0) ? target.div(cost).mul(PERCENT).toFixed(0) : '0';

  return (
    `${marker} <b>${title} · <a href="${escapeHtml(fundingRate.futuresLink, true)}">${escapeHtml(fundingRate.exchange)}</a></b>\n` +
    `Цена: ${sidePrice(fundingRate.markPrice, fundingRate.multiplier)} · ${range}\n` +
    `Количество: ${coins} ($${cost.toFixed(2)})\n` +
    `Ставка: ${rate(fundingRate.fundingRate)} · прогноз: ${rate(predicted)}\n` +
    `Выплата: <b>$${signedFixed(tick, 2)}</b> · ${everyHours(fundingRate.intervalHours)}\n` +
    `Стоп-лосс: -$${target.toFixed(0)} (-${targetShare}%)\n` +
    `Тейк-профит: +$${target.toFixed(0)} (+${targetShare}%)`
  );
};

const cardText = (item: EnrichedFuturesOpportunity, pinned: boolean): string => {
  const opportunity = item.opportunity;
  const buy = opportunity.buy;
  const sell = opportunity.sell;
  const coin = opportunity.symbol.endsWith(QUOTE)
    ? opportunity.symbol.slice(0, -QUOTE.length)
    : opportunity.symbol;
  const coins = `${price(item.matchedQty)} ${coin}`;
  const parts = slicePlan(
    item.matchedQty,
    buy.lot,
    sell.lot,
    item.longEntryPrice,
    item.shortEntryPrice
  );
  let head = `<b>${escapeHtml(opportunity.symbol)}</b>`;
  const target = opportunity.volumePerExchange.mul(TARGET_PERCENT).div(PERCENT);

  if (pinned) {
    head += ` · ${PINNED_LABEL}`;
  }

  const longLeg = leg(
    'Лонг',
    '🟢',
    buy,
    opportunity.buyPredictedRate,
    opportunity.buyTickProfit,
    coins,
    item.matchedQty.mul(item.longEntryPrice),
    target,
    priceRange(item.longPriceLow, item.longPriceHigh, item.longLevels)
  );
  const shortLeg = leg(
    'Шорт',
    '🔴',
    sell,
    opportunity.sellPredictedRate,
    opportunity.sellTickProfit,
    coins,
    item.matchedQty.mul(item.shortEntryPrice),
    target,
    priceRange(item.shortPriceLow, item.shortPriceHigh, item.shortLevels)
  );

  return [
    head,
    longLeg,
    shortLeg,
    [
      `Ставка: <b>${percent(opportunity.rateSpread)}</b>`,
      `Прогнозный: <b>${percent(opportunity.predictedRateSpread)}</b>`,
      `Цена: <b>${percent(opportunity.priceSpread, 3)}</b>`,
      `По стакану: вход ${signedFixed(item.entrySpread, 3)}%, выход ${signedFixed(item.exitSpread, 3)}%`,
    ].join('\n'),
    [
      positionLine(parts, coin),
      eventLine(
        opportunity.firstTickProfit,
        opportunity.nextEventAt,
        opportunity.roundTripFees,
        item.netProfit
      ),
    ].join('\n'),
  ].join('\n\n');
};

const missingText = (key: string): string => {
  const [symbol, longExchange, shortExchange] = key.split(':');

  return (
    `<b>${escapeHtml(symbol)}</b> · ${PINNED_LABEL}\n` +
    `Данных по связке нет: лонг ${escapeHtml(longExchange)}, шорт ${escapeHtml(shortExchange)}. ` +
    'Они появятся, когда обе биржи отдадут ставки и стаканы.'
  );
};

const buttonLabel = (item: EnrichedFuturesOpportunity, marker: string): string => {
  const opportunity = item.opportunity;
  const prefix = marker ? `${marker} ` : '';

  return (
    `${prefix}${opportunity.symbol} | ${percent(opportunity.priceSpread, 3)} | ` +
    `${percent(opportunity.rateSpread)}`
  );
};

export const cardOf = (item: EnrichedFuturesOpportunity, marker: string, pinned = false): Card => ({
  button: buttonLabel(item, marker),
  key: item.key,
  pinned,
  text: cardText(item, pinned),
});

export const pinnedCards = (service: FuturesService): Card[] =>
  service.opportunities.pinnedOpportunities().map(([key, item]) =>
    item
      ? cardOf(item, PINNED_MARK, true)
      : {
          button: `${PINNED_MARK} ${key.split(':')[0]} | нет данных`,
          key,
          pinned: true,
          text: missingText(key),
        }
  );

export const listedCards = (service: FuturesService): Card[] => {
  const items = service.opportunities
    .cachedOpportunities()
    .filter((item) => service.meetsThresholds(item));
  const groups = groupCards(
    items.map((item) => ({ item, label: '' })),
    opportunityLinks(items),
    items.map((item) => item.netProfit),
    (entry, best) => ({
      ...entry,
      label: best ? BEST_MARK : MEMBER_MARK,
    })
  );

  return groups.flatMap((group) => group.cards.map(({ item, label }) => cardOf(item, label)));
};

export const findCard = (service: FuturesService, key: string): Card | null =>
  [...pinnedCards(service), ...listedCards(service)].find((card) => card.key === key) ?? null;
