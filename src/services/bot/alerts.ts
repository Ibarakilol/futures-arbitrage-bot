import { type Bot, GrammyError, HttpError } from 'grammy';

import type { EnrichedFuturesOpportunity } from '../../interfaces/futures.js';
import type { SettingsStore } from '../../storage/settings.js';
import { logger } from '../../utils/logger.js';
import { groupCards } from '../grouping.js';
import { opportunityLinks } from '../scanner.js';
import type { FuturesService } from '../service.js';

import { createCard } from './cards.js';
import type { BotContext } from './context.js';
import { buildCardKeyboard } from './keyboards.js';

export const ALERT_INTERVAL = 5;
const RETRY_WAIT = 60;

const STORE_SCOPE = 'alerts';

const log = logger('bot.alerts');

interface Alert {
  best: EnrichedFuturesOpportunity;
  keys: Set<string>;
  size: number;
}

const pad = (value: number): string => String(value).padStart(2, '0');

const storedDate = (value: Date | null): string => {
  if (!value) {
    return 'None';
  }

  return (
    `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ` +
    `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`
  );
};

export const alertKey = (item: EnrichedFuturesOpportunity): string =>
  `${item.key}:${storedDate(item.opportunity.nextEventAt)}`;

export const buildAlerts = (service: FuturesService): Alert[] => {
  const items = service.opportunities
    .cachedOpportunities()
    .filter((item) => service.qualifiesForEntry(item));
  const groups = groupCards(
    items,
    opportunityLinks(items),
    items.map((item) => item.netProfit),
    (item) => item
  );
  const alerts = groups.map((group) => ({
    best: group.cards[0],
    keys: new Set(group.cards.map((item) => alertKey(item))),
    size: group.cards.length,
  }));

  return alerts.sort((first, second) => second.best.netProfit.cmp(first.best.netProfit));
};

export const formatAlertText = (fresh: Alert[], text: string): string => {
  const size = fresh[0].size;
  const title =
    size === 1 ? '🔔 <b>Новая сделка</b>' : `🔔 <b>Новая группа сделок</b> (связок: ${size})`;
  let message = `${title}\n\n${text}`;

  if (fresh.length > 1) {
    message += `\n\nЕщё новых карточек и групп: ${fresh.length - 1}. Список: /opportunities`;
  }

  return message;
};

export class AlertNotifier {
  private readonly bot: Bot<BotContext>;
  private readonly chatId: number;
  private readonly scope: string;
  private readonly service: FuturesService;
  private readonly store: SettingsStore;
  private announced: Set<string>;
  private retryAt = 0;

  constructor(bot: Bot<BotContext>, service: FuturesService, chatId: number, store: SettingsStore) {
    this.bot = bot;
    this.service = service;
    this.chatId = chatId;
    this.store = store;
    this.scope = `${STORE_SCOPE}:${chatId}`;

    const saved = store.read(this.scope).announced;

    this.announced = new Set(
      Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : []
    );
  }

  async refresh(): Promise<void> {
    const service = this.service;

    if (!service.opportunities.ready || !service.settings.alerts) {
      return;
    }

    const candidates = buildAlerts(service);
    const current = new Set(candidates.flatMap((alert) => [...alert.keys]));
    const announced = new Set([...this.announced].filter((key) => current.has(key)));
    const fresh = candidates.filter((alert) => ![...alert.keys].every((key) => announced.has(key)));

    if (fresh.length > 0 && performance.now() / 1000 >= this.retryAt) {
      if (await this.deliver(fresh)) {
        for (const alert of fresh) {
          for (const key of alert.keys) {
            announced.add(key);
          }
        }
      } else {
        this.retryAt = performance.now() / 1000 + RETRY_WAIT;
      }
    }

    if (
      announced.size !== this.announced.size ||
      [...announced].some((key) => !this.announced.has(key))
    ) {
      this.announced = announced;
      this.store.write(this.scope, { announced: [...announced].sort() });
    }
  }

  private async deliver(fresh: Alert[]): Promise<boolean> {
    const card = createCard(fresh[0].best, '');

    try {
      await this.bot.api.sendMessage(this.chatId, formatAlertText(fresh, card.text), {
        reply_markup: buildCardKeyboard(card),
      });
    } catch (error) {
      if (error instanceof GrammyError || error instanceof HttpError) {
        log.warn(`уведомление для ${this.chatId} не доставлено: ${error.message}`);

        return false;
      }

      throw error;
    }

    return true;
  }
}
