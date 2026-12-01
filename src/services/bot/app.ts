import { Bot } from 'grammy';

import { HttpClient } from '../../api/http-client.js';
import type { AppSettings } from '../../config/env.js';
import { DATABASE_FILE } from '../../constants/storage.js';
import { connect } from '../../storage/database.js';
import { SettingsStore } from '../../storage/settings.js';
import { logger } from '../../utils/logger.js';
import { runLoop } from '../../utils/run-loop.js';
import { FuturesRuntime } from '../runtime.js';

import { registerHandlers } from './handlers/index.js';
import { COMMANDS } from './handlers/start.js';
import { createAccessMiddleware } from './access.js';
import { ALERT_INTERVAL, AlertNotifier } from './alerts.js';
import type { BotContext } from './context.js';
import { LIVE_INTERVAL, LiveViews } from './live.js';
import { createPendingMiddleware, PendingInputs } from './pending.js';

const TELEGRAM_API = 'https://api.telegram.org';
const TELEGRAM_CHECK_TIMEOUT_MS = 20_000;

const log = logger('bot.app');

export const run = async (settings: AppSettings): Promise<void> => {
  log.info('Запуск бота');

  if (settings.allowedUserIds.size === 0) {
    log.warn('ALLOWED_USER_IDS пуст: бот ответит всем отказом и покажет их id');
  }

  const client = new HttpClient(undefined, settings.proxyUrl || undefined);
  const db = connect(DATABASE_FILE);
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

  let stopping = false;

  const requestStop = (): void => {
    if (stopping) {
      return;
    }

    stopping = true;
    void bot.stop().catch((error) => log.error('Не удалось остановить бота', error));
  };

  const handleUnhandled = (reason: unknown): void => {
    log.error('Необработанная ошибка процесса', reason);
    process.exitCode = 1;
    requestStop();
  };

  const handleUncaught = (error: Error): void => {
    log.error('Необработанное исключение', error);
    process.exitCode = 1;
    requestStop();
  };

  process.once('SIGINT', requestStop);
  process.once('SIGTERM', requestStop);
  process.on('unhandledRejection', handleUnhandled);
  process.on('uncaughtException', handleUncaught);

  try {
    log.info('Проверка Telegram...');

    let username: string;

    try {
      const response = await fetch(`${TELEGRAM_API}/bot${settings.botToken}/getMe`, {
        signal: AbortSignal.timeout(TELEGRAM_CHECK_TIMEOUT_MS),
      });
      const payload = (await response.json()) as {
        description?: string;
        ok: boolean;
        result?: { username?: string };
      };

      if (!payload.ok) {
        throw new Error(payload.description ?? `HTTP ${response.status}`);
      }

      username = payload.result?.username ?? 'unknown';
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      throw new Error(`Не удалось подключиться к Telegram: ${message}`, {
        cause: error,
      });
    }

    log.info(`Telegram: @${username}`);

    futures.start();
    log.info('Циклы фьючерсов запущены');

    await bot.api.setMyCommands(COMMANDS);
    await bot.start({
      onStart: (info) => log.info(`Бот запущен: @${info.username}`),
    });
  } finally {
    process.off('SIGINT', requestStop);
    process.off('SIGTERM', requestStop);
    process.off('unhandledRejection', handleUnhandled);
    process.off('uncaughtException', handleUncaught);
    controller.abort();
    await Promise.allSettled(tasks);
    await futures.stop();
    client.close();
    db.close();
  }
};
