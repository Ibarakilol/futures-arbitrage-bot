import type { Bot } from 'grammy';

import { KEY_PARTS } from '../../scanner.js';
import type { BotContext } from '../context.js';
import { editText } from '../messages.js';
import { renderCardView, renderListView, type View } from '../views.js';

const INVALID_DEAL = 'Некорректная сделка';

const keyOf = (callbackData: string): string | null => {
  const key = callbackData.slice(callbackData.indexOf(':') + 1);

  return key.split(':').length === KEY_PARTS ? key : null;
};

const render = async (ctx: BotContext, key: string | null, view: View): Promise<void> => {
  const [text, markup] = view;

  await editText(ctx, text, markup);

  const message = ctx.callbackQuery?.message;

  if (message) {
    ctx.live.track(message.chat.id, ctx.service, message.message_id, key, text, markup);
  }
};

export const registerOpportunitiesHandlers = (bot: Bot<BotContext>): void => {
  bot.command('opportunities', async (ctx) => {
    const [text, markup] = renderListView(ctx.service);
    const sent = await ctx.reply(text, { reply_markup: markup });

    ctx.live.track(sent.chat.id, ctx.service, sent.message_id, null, text, markup);
  });

  bot.callbackQuery('list', async (ctx) => {
    await render(ctx, null, renderListView(ctx.service));
  });

  bot.callbackQuery(/^open:/, async (ctx) => {
    const key = keyOf(ctx.callbackQuery.data);

    if (!key) {
      await ctx.answerCallbackQuery({ text: INVALID_DEAL });

      return;
    }

    await render(ctx, key, renderCardView(ctx.service, key));
  });

  bot.callbackQuery(/^pin:/, async (ctx) => {
    const key = keyOf(ctx.callbackQuery.data);

    if (!key) {
      await ctx.answerCallbackQuery({ text: INVALID_DEAL });

      return;
    }

    ctx.service.pin(key);
    await render(ctx, key, renderCardView(ctx.service, key));
  });

  bot.callbackQuery(/^unpin:/, async (ctx) => {
    const key = keyOf(ctx.callbackQuery.data);

    if (!key) {
      await ctx.answerCallbackQuery({ text: INVALID_DEAL });

      return;
    }

    ctx.service.unpin(key);
    await render(ctx, key, renderCardView(ctx.service, key));
  });
};
