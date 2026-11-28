import { run } from './bot/app.js';
import { type AppSettings, loadSettings } from './config/env.js';

const main = async (): Promise<void> => {
  let settings: AppSettings;

  try {
    settings = loadSettings();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;

    return;
  }

  try {
    await run(settings);
  } catch (error) {
    console.error('Бот остановлен с ошибкой:', error);
    process.exitCode = 1;
  }
};

await main();
