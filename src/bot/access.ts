import type { MiddlewareFn } from 'grammy';

import type { FuturesService } from '../services/service.js';

import type { BotContext } from './context.js';

export const createAccessMiddleware =
  (services: Map<number, FuturesService>): MiddlewareFn<BotContext> =>
  async (ctx, next) => {
    const user = ctx.from;

    if (!user) {
      return;
    }

    const service = services.get(user.id);

    if (service) {
      ctx.service = service;
      await next();

      return;
    }

    if (ctx.message) {
      await ctx.reply(`Доступ закрыт. Ваш id: ${user.id}`);

      return;
    }

    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({ show_alert: true, text: 'Доступ закрыт' });
    }
  };
