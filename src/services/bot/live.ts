import { type Bot, GrammyError, HttpError } from 'grammy';
import type { InlineKeyboardMarkup } from 'grammy/types';

import { HOUR } from '../../constants/units.js';
import { logger } from '../../utils/logger.js';
import type { FuturesService } from '../service.js';

import type { BotContext } from './context.js';
import { isNotModified } from './messages.js';
import { renderCardView, renderListView } from './views.js';

export const LIVE_INTERVAL = 15;
const LIVE_TTL = HOUR;

const log = logger('bot.live');

interface Live {
  key: string | null;
  markup: InlineKeyboardMarkup | undefined;
  messageId: number;
  service: FuturesService;
  text: string;
  touched: number;
}

export class LiveViews {
  private readonly bot: Bot<BotContext>;
  private readonly views = new Map<number, Live>();

  constructor(bot: Bot<BotContext>) {
    this.bot = bot;
  }

  track(
    chatId: number,
    service: FuturesService,
    messageId: number,
    key: string | null,
    text: string,
    markup: InlineKeyboardMarkup | undefined
  ): void {
    this.views.set(chatId, {
      key,
      markup,
      messageId,
      service,
      text,
      touched: performance.now() / 1000,
    });
  }

  async refresh(): Promise<void> {
    const now = performance.now() / 1000;

    for (const [chatId, live] of [...this.views]) {
      if (now - live.touched > LIVE_TTL) {
        this.views.delete(chatId);
      } else {
        await this.redraw(chatId, live);
      }
    }
  }

  private async redraw(chatId: number, live: Live): Promise<void> {
    const [text, markup] =
      live.key === null ? renderListView(live.service) : renderCardView(live.service, live.key);

    if (
      text === live.text &&
      JSON.stringify(markup ?? null) === JSON.stringify(live.markup ?? null)
    ) {
      return;
    }

    try {
      await this.bot.api.editMessageText(chatId, live.messageId, text, {
        reply_markup: markup,
      });
    } catch (error) {
      if (error instanceof GrammyError && error.error_code === 429) {
        return;
      }

      if (error instanceof GrammyError && error.error_code === 403) {
        this.views.delete(chatId);

        return;
      }

      if (!isNotModified(error)) {
        if (error instanceof GrammyError || error instanceof HttpError) {
          log.warn(`не удалось обновить сообщение чата ${chatId}: ${error.message}`);

          return;
        }

        throw error;
      }
    }

    live.text = text;
    live.markup = markup;
  }
}
