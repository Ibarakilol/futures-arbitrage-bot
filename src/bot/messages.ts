import { GrammyError } from 'grammy';
import type { InlineKeyboardMarkup } from 'grammy/types';

import type { BotContext } from './context.js';

export const NOT_MODIFIED = 'message is not modified';

export const isNotModified = (error: unknown): boolean =>
  error instanceof GrammyError && error.description.includes(NOT_MODIFIED);

export const editText = async (
  ctx: BotContext,
  text: string,
  keyboard?: InlineKeyboardMarkup
): Promise<void> => {
  if (ctx.callbackQuery?.message) {
    try {
      await ctx.editMessageText(text, { reply_markup: keyboard });
    } catch (error) {
      if (!isNotModified(error)) {
        throw error;
      }
    }
  }

  await ctx.answerCallbackQuery();
};
