import type { InlineKeyboardMarkup } from 'grammy/types';

import type { Card } from './cards.js';

export const listKeyboard = (cards: Card[]): InlineKeyboardMarkup | undefined => {
  if (cards.length === 0) {
    return undefined;
  }

  return {
    inline_keyboard: cards.map((card) => [
      { callback_data: `open:${card.key}`, text: card.button },
    ]),
  };
};

export const backKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [[{ callback_data: 'list', text: '← К списку' }]],
});

export const cardKeyboard = (card: Card): InlineKeyboardMarkup => {
  const action = card.pinned
    ? { callback_data: `unpin:${card.key}`, text: 'Открепить сделку' }
    : { callback_data: `pin:${card.key}`, text: '📌 Закрепить сделку' };

  return {
    inline_keyboard: [[action], [{ callback_data: 'list', text: '← К списку' }]],
  };
};
