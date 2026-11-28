import { Bot } from 'grammy';

import { HttpClient } from '../api/http-client.js';
import type { AppSettings } from '../config/env.js';
import { logger } from '../logger.js';
import { FuturesRuntime } from '../services/runtime.js';
import { connect } from '../storage/database.js';
import { SettingsStore } from '../storage/settings.js';
import { runLoop } from '../utils/run-loop.js';

import { registerHandlers } from './handlers/index.js';
import { COMMANDS } from './handlers/start.js';
import { createAccessMiddleware } from './access.js';
import { ALERT_INTERVAL, AlertNotifier } from './alerts.js';
import type { BotContext } from './context.js';
import { LIVE_INTERVAL, LiveViews } from './live.js';
import { createPendingMiddleware, PendingInputs } from './pending.js';

const log = logger('bot.app');

export const run = async (settings: AppSettings): Promise<void> => {
  if (settings.allowedUserIds.size === 0) {
    log.warn('ALLOWED_USER_IDS пуст: бот ответит всем отказом и покажет их id');
  }

  const client = new HttpClient(undefined, settings.proxyUrl || undefined);
  const db = connect(settings.dbPath);
  const futures = new FuturesRuntime(client, db, settings.allowedUserIds);
  const bot = new Bot<BotContext>(settings.botToken);
  const live = new LiveViews(bot);
  const pending = new PendingInputs();
  const store = new SettingsStore(db);

  store.load();

  bot.api.config.use((prev, method, payload) => {
    if (method !== 'sendMessage' && method !== 'editMessageText') {
      return prev(method, payload);
    }

    return prev(method, {
      link_preview_options: { is_disabled: true },
      parse_mode: 'HTML',
      ...payload,
    });
  });

  bot.use(async (ctx, next) => {
    ctx.live = live;
    ctx.pending = pending;
    await next();
  });
  bot.use(createAccessMiddleware(futures.services));
  bot.use(createPendingMiddleware(pending));
  registerHandlers(bot);

  const notifiers = [...futures.services].map(
    ([userId, service]) => new AlertNotifier(bot, service, userId, store)
  );
  const controller = new AbortController();
  const tasks = [
    ...notifiers.map((notifier) =>
      runLoop(() => notifier.refresh(), ALERT_INTERVAL, 'уведомления', controller.signal)
    ),
    runLoop(() => live.refresh(), LIVE_INTERVAL, 'обновление сообщений', controller.signal),
  ];

  const requestStop = (): void => {
    void bot.stop();
  };

  process.once('SIGINT', requestStop);
  process.once('SIGTERM', requestStop);

  futures.start();

  try {
    await bot.api.setMyCommands(COMMANDS);
    await bot.start({
      onStart: (info) => log.info(`Бот запущен: @${info.username}`),
    });
  } finally {
    process.off('SIGINT', requestStop);
    process.off('SIGTERM', requestStop);
    controller.abort();
    await Promise.allSettled(tasks);
    await futures.stop();
    client.close();
    db.close();
  }
};
