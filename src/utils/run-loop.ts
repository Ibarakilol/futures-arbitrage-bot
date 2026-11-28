import { setTimeout as delay } from 'node:timers/promises';

import { logger } from '../logger.js';

const log = logger('core.loops');

const waitForAbort = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve();

      return;
    }

    signal.addEventListener('abort', () => resolve(), { once: true });
  });

export const runLoop = async (
  step: () => Promise<void>,
  intervalSeconds: number,
  name: string,
  signal: AbortSignal,
  waitFor?: Promise<void>
): Promise<void> => {
  if (waitFor) {
    await Promise.race([waitFor, waitForAbort(signal)]);
  }

  while (!signal.aborted) {
    try {
      await step();
    } catch (error) {
      if (signal.aborted) {
        return;
      }

      log.error(`цикл ${name} упал`, error);
    }

    try {
      await delay(intervalSeconds * 1000, undefined, { signal });
    } catch {
      return;
    }
  }
};
