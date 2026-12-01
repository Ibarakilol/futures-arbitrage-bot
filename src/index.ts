import { type AppSettings, loadSettings } from './config/env.js';
import { run } from './services/bot/app.js';
import { logger } from './utils/logger.js';

const log = logger('app');

const main = async (): Promise<void> => {
  let settings: AppSettings;

  try {
    settings = loadSettings();
  } catch (error) {
    log.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;

    return;
  }

  try {
    await run(settings);
  } catch (error) {
    log.error('Бот остановлен с ошибкой:', error);
    process.exitCode = 1;
  }
};

await main();
