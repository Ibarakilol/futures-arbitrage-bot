import type { MiddlewareFn } from 'grammy';

import { MINUTE } from '../../constants/units.js';

import type { BotContext } from './context.js';

const PENDING_TTL = 5 * MINUTE;
const ASKING_PREFIXES = ['set:', 'bl:add'];

interface PendingItem {
  expiresAt: number;
  field: string;
}

export class PendingInputs {
  private readonly items = new Map<number, PendingItem>();

  ask(userId: number, field: string): void {
    this.items.set(userId, {
      expiresAt: performance.now() / 1000 + PENDING_TTL,
      field,
    });
  }

  peek(userId: number): string | null {
    const item = this.items.get(userId);

    if (!item) {
      return null;
    }

    if (performance.now() / 1000 > item.expiresAt) {
      this.items.delete(userId);

      return null;
    }

    return item.field;
  }

  cancel(userId: number): void {
    this.items.delete(userId);
  }
}

export const createPendingMiddleware =
  (pending: PendingInputs): MiddlewareFn<BotContext> =>
  async (ctx, next) => {
    const user = ctx.from;

    if (!user) {
      await next();

      return;
    }

    const data = ctx.callbackQuery?.data ?? '';
    const isCommand = (ctx.message?.text ?? '').startsWith('/');
    const isAsking = ASKING_PREFIXES.some((prefix) => data.startsWith(prefix));

    if (isCommand || (ctx.callbackQuery !== undefined && !isAsking)) {
      pending.cancel(user.id);
    }

    await next();
  };
