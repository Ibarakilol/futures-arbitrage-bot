import type { Decimal } from 'decimal.js';

import { PERCENT } from '../../constants/units.js';
import type { FundingRate } from '../../interfaces/exchange.js';
import type { EnrichedFuturesOpportunity } from '../../interfaces/futures.js';
import { slicePlan } from '../execution.js';
import { groupCards } from '../grouping.js';
import { opportunityLinks } from '../scanner.js';
import type { FuturesService } from '../service.js';

import {
  escapeHtml,
  formatClock,
  formatDuration,
  formatEveryHours,
  formatFee,
  formatPercent,
  formatPrice,
  formatPriceRange,
  formatTimes,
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

const formatSigned = (value: Decimal, digits: number): string =>
  `${value.isNeg() ? '' : '+'}${value.toFixed(digits)}`;

const formatRate = (value: Decimal): string => `${formatSigned(value, 4)}%`;

const formatSidePrice = (value: Decimal, multiplier: Decimal): string =>
  formatPrice(multiplier.gt(1) ? value.div(multiplier) : value);

const formatEventLine = (
  amount: Decimal,
  at: Date | null,
  commission: Decimal,
  profit: Decimal
): string => {
  const payout = `Выплата: <b>$${formatSigned(amount, 2)}</b>`;
  const commissionLine = `Комиссии: <b>$${formatFee(commission)}</b>`;
  const net = `💰 Прибыль: <b>$${formatSigned(profit, 2)}</b>`;

  if (!at) {
    return `${payout}\n${commissionLine}\n${net}\nВыплаты ног не совпадают: на первом тике заплатит только одна`;
  }

  const left = (at.getTime() - Date.now()) / 1000;

  if (left <= 0) {
    return `${payout}\n${commissionLine}\n${net}\nОбновляем время выплаты`;
  }

  return `${payout} в ${formatClock(at)}, через ${formatDuration(left)}\n${commissionLine}\n${net}`;
};

const formatPositionLine = (parts: Decimal[], coin: string): string => {
  if (parts.length < 2) {
    return 'Позиция: одним ордером';
  }

  const groups: { count: number; size: string }[] = [];

  for (const part of parts) {
    const size = formatPrice(part);
    const last = groups.at(-1);

    if (last && last.size === size) {
      last.count += 1;
    } else {
      groups.push({ count: 1, size });
    }
  }

  const orders = groups
    .map((group) => `${formatTimes(group.count)} по <code>${group.size}</code>`)
    .join(', ');

  return `Позиция: ${orders} ${escapeHtml(coin)}`;
};

// Both legs hold equal coins, not equal money, so each shows its dollar value.
const formatLeg = (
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
    `Цена: ${formatSidePrice(fundingRate.markPrice, fundingRate.multiplier)} · ${range}\n` +
    `Количество: ${coins} ($${cost.toFixed(2)})\n` +
    `Ставка: ${formatRate(fundingRate.fundingRate)} · прогноз: ${formatRate(predicted)}\n` +
    `Выплата: <b>$${formatSigned(tick, 2)}</b> · ${formatEveryHours(fundingRate.intervalHours)}\n` +
    `SL: -$${target.toFixed(0)} (-${targetShare}%), TP: +$${target.toFixed(0)} (+${targetShare}%)`
  );
};

const formatCardText = (item: EnrichedFuturesOpportunity, pinned: boolean): string => {
  const opportunity = item.opportunity;
  const buy = opportunity.buy;
  const sell = opportunity.sell;
  const coin = opportunity.symbol.endsWith(QUOTE)
    ? opportunity.symbol.slice(0, -QUOTE.length)
    : opportunity.symbol;
  const coins = `${formatPrice(item.matchedQty)} ${coin}`;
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

  const longLeg = formatLeg(
    'Лонг',
    '🟢',
    buy,
    opportunity.buyPredictedRate,
    opportunity.buyTickProfit,
    coins,
    item.matchedQty.mul(item.longEntryPrice),
    target,
    formatPriceRange(item.longPriceLow, item.longPriceHigh, item.longLevels)
  );
  const shortLeg = formatLeg(
    'Шорт',
    '🔴',
    sell,
    opportunity.sellPredictedRate,
    opportunity.sellTickProfit,
    coins,
    item.matchedQty.mul(item.shortEntryPrice),
    target,
    formatPriceRange(item.shortPriceLow, item.shortPriceHigh, item.shortLevels)
  );

  return [
    head,
    longLeg,
    shortLeg,
    [
      `Ставка: <b>${formatPercent(opportunity.rateSpread)}</b>`,
      `Прогнозный: <b>${formatPercent(opportunity.predictedRateSpread)}</b>`,
      `Цена: <b>${formatPercent(opportunity.priceSpread, 3)}</b>`,
      `По стакану: вход ${formatSigned(item.entrySpread, 3)}%, выход ${formatSigned(item.exitSpread, 3)}%`,
    ].join('\n'),
    [
      formatPositionLine(parts, coin),
      formatEventLine(
        opportunity.firstTickProfit,
        opportunity.nextEventAt,
        opportunity.roundTripFees,
        item.netProfit
      ),
    ].join('\n'),
  ].join('\n\n');
};

const formatMissingText = (key: string): string => {
  const [symbol, longExchange, shortExchange] = key.split(':');

  return (
    `<b>${escapeHtml(symbol)}</b> · ${PINNED_LABEL}\n` +
    `Данных по связке нет: лонг ${escapeHtml(longExchange)}, шорт ${escapeHtml(shortExchange)}. ` +
    'Они появятся, когда обе биржи отдадут ставки и стаканы.'
  );
};

const formatButtonLabel = (item: EnrichedFuturesOpportunity, marker: string): string => {
  const opportunity = item.opportunity;
  const prefix = marker ? `${marker} ` : '';

  return (
    `${prefix}${opportunity.symbol} | ${formatPercent(opportunity.priceSpread, 3)} | ` +
    `${formatPercent(opportunity.rateSpread)}`
  );
};

export const createCard = (
  item: EnrichedFuturesOpportunity,
  marker: string,
  pinned = false
): Card => ({
  button: formatButtonLabel(item, marker),
  key: item.key,
  pinned,
  text: formatCardText(item, pinned),
});

export const getPinnedCards = (service: FuturesService): Card[] =>
  service.opportunities.pinnedOpportunities().map(([key, item]) =>
    item
      ? createCard(item, PINNED_MARK, true)
      : {
          button: `${PINNED_MARK} ${key.split(':')[0]} | нет данных`,
          key,
          pinned: true,
          text: formatMissingText(key),
        }
  );

export const getListedCards = (service: FuturesService): Card[] => {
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

  return groups.flatMap((group) => group.cards.map(({ item, label }) => createCard(item, label)));
};

export const findCard = (service: FuturesService, key: string): Card | null =>
  [...getPinnedCards(service), ...getListedCards(service)].find((card) => card.key === key) ?? null;
