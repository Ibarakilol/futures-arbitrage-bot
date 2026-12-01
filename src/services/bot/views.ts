import type { InlineKeyboardMarkup } from 'grammy/types';

import type { FuturesService } from '../service.js';

import { findCard, getListedCards, getPinnedCards } from './cards.js';
import { formatExchangesNotResponded } from './formatting.js';
import { buildBackKeyboard, buildCardKeyboard, buildListKeyboard } from './keyboards.js';

export type View = [text: string, keyboard: InlineKeyboardMarkup | undefined];

export const renderListView = (service: FuturesService): View => {
  if (!service.opportunities.ready) {
    return ['Ставки финансирования ещё не загружены, идёт первый цикл опроса', undefined];
  }

  const cards = [...getPinnedCards(service), ...getListedCards(service)];
  const errors = service.market.errors;
  const lines = errors.length > 0 ? [`⚠️ ${formatExchangesNotResponded(errors.length)}`] : [];

  lines.push(cards.length > 0 ? `Сделок: ${cards.length}` : 'Прибыльных сделок не найдено');

  return [lines.join('\n'), buildListKeyboard(cards)];
};

export const renderCardView = (service: FuturesService, key: string): View => {
  const card = findCard(service, key);

  if (!card) {
    return ['Выбранной связки больше нет в списке', buildBackKeyboard()];
  }

  return [card.text, buildCardKeyboard(card)];
};
