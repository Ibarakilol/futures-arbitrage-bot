import type { InlineKeyboardMarkup } from 'grammy/types';

import type { FuturesService } from '../services/service.js';

import { findCard, listedCards, pinnedCards } from './cards.js';
import { exchangesNotResponded } from './formatting.js';
import { backKeyboard, cardKeyboard, listKeyboard } from './keyboards.js';

export type View = [text: string, keyboard: InlineKeyboardMarkup | undefined];

export const listView = (service: FuturesService): View => {
  if (!service.opportunities.ready) {
    return ['Ставки финансирования ещё не загружены, идёт первый цикл опроса', undefined];
  }

  const cards = [...pinnedCards(service), ...listedCards(service)];
  const errors = service.market.errors;
  const lines = errors.length > 0 ? [`⚠️ ${exchangesNotResponded(errors.length)}`] : [];

  lines.push(cards.length > 0 ? `Сделок: ${cards.length}` : 'Прибыльных сделок не найдено');

  return [lines.join('\n'), listKeyboard(cards)];
};

export const cardView = (service: FuturesService, key: string): View => {
  const card = findCard(service, key);

  if (!card) {
    return ['Выбранной связки больше нет в списке', backKeyboard()];
  }

  return [card.text, cardKeyboard(card)];
};
