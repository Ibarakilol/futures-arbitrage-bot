import type { Bot } from 'grammy';
import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';

import { BlacklistError } from '../../../storage/blacklist.js';
import type { FuturesService } from '../../service.js';
import type { BotContext } from '../context.js';
import { escapeHtml } from '../formatting.js';
import { editText } from '../messages.js';

const ADD_FIELD = 'blacklist';
const ADD_PROMPT = 'Укажите SYMBOL [БИРЖА], чтобы добавить в черный список:';
const ALL_EXCHANGES = 'все биржи';

const formatBlacklistText = (service: FuturesService): string => {
  const entries = service.blacklist.entries();

  if (entries.length === 0) {
    return '🚫 <b>Чёрный список</b> пуст';
  }

  const lines = entries.map(
    (entry) => `• ${escapeHtml(entry.symbol)} — ${escapeHtml(entry.exchange || ALL_EXCHANGES)}`
  );

  return [`🚫 <b>Чёрный список</b> (${entries.length})`, '', ...lines].join('\n');
};

const buildBlacklistKeyboard = (service: FuturesService): InlineKeyboardMarkup => {
  const entries = service.blacklist.entries();
  const rows: InlineKeyboardButton[][] = entries.map((entry) => [
    {
      callback_data: `bl:del:${entry.entryId}`,
      text: `❌ ${entry.symbol} · ${entry.exchange || ALL_EXCHANGES}`,
    },
  ]);

  rows.push([{ callback_data: 'bl:add', text: '➕ Добавить' }]);

  return { inline_keyboard: rows };
};

export const registerBlacklistHandlers = (bot: Bot<BotContext>): void => {
  bot.command('blacklist', async (ctx) => {
    await ctx.reply(formatBlacklistText(ctx.service), {
      reply_markup: buildBlacklistKeyboard(ctx.service),
    });
  });

  bot.callbackQuery('bl:add', async (ctx) => {
    if (ctx.callbackQuery.message) {
      ctx.pending.ask(ctx.from.id, ADD_FIELD);
      await ctx.reply(ADD_PROMPT);
    }

    await ctx.answerCallbackQuery();
  });

  bot.on('message:text', async (ctx, next) => {
    if (ctx.pending.peek(ctx.from.id) !== ADD_FIELD) {
      await next();

      return;
    }

    const text = ctx.message.text.trim();
    const space = text.indexOf(' ');
    const symbol = space === -1 ? text : text.slice(0, space);
    const exchange = space === -1 ? '' : text.slice(space + 1);

    try {
      ctx.service.blacklist.add(exchange, symbol);
    } catch (error) {
      if (!(error instanceof BlacklistError)) {
        throw error;
      }

      await ctx.reply(`Не удалось добавить: ${escapeHtml(error.message, false)}`);

      return;
    }

    ctx.pending.cancel(ctx.from.id);

    await ctx.reply(formatBlacklistText(ctx.service), {
      reply_markup: buildBlacklistKeyboard(ctx.service),
    });
  });

  bot.callbackQuery(/^bl:del:/, async (ctx) => {
    const entryId = ctx.callbackQuery.data.slice('bl:del:'.length);

    if (/^\d+$/.test(entryId)) {
      ctx.service.blacklist.remove(Number(entryId));
    }

    await editText(ctx, formatBlacklistText(ctx.service), buildBlacklistKeyboard(ctx.service));
  });
};
