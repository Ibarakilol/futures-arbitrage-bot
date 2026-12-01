import { MINUTE } from '../constants/units.js';
import { logger } from '../utils/logger.js';
import { runLoop } from '../utils/run-loop.js';

import type { FundingMarket } from './market.js';
import type { FuturesService } from './service.js';

const RATES_INTERVAL = MINUTE;
const OPPORTUNITY_INTERVAL = 30;

const log = logger('futures.loops');

export class FuturesLoops {
  private readonly controller = new AbortController();
  private readonly market: FundingMarket;
  private readonly services: FuturesService[];
  private tasks: Promise<void>[] = [];

  constructor(market: FundingMarket, services: FuturesService[]) {
    this.market = market;
    this.services = services;
  }

  start(): void {
    this.tasks = [
      runLoop(() => this.market.refreshRates(), RATES_INTERVAL, 'ставки', this.controller.signal),
      runLoop(
        () => this.refreshOpportunities(),
        OPPORTUNITY_INTERVAL,
        'связки',
        this.controller.signal,
        this.market.warmedUp.promise
      ),
    ];
  }

  async stop(): Promise<void> {
    this.controller.abort();
    await Promise.allSettled(this.tasks);
  }

  private async refreshOpportunities(): Promise<void> {
    for (const service of this.services) {
      try {
        await service.refreshOpportunities();
      } catch (error) {
        if (this.controller.signal.aborted) {
          return;
        }

        log.error('связки пользователя не обновлены', error);
      }
    }
  }
}
