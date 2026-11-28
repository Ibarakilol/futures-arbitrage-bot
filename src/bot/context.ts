import type { Context } from 'grammy';

import type { FuturesService } from '../services/service.js';

import type { LiveViews } from './live.js';
import type { PendingInputs } from './pending.js';

export interface BotContext extends Context {
  live: LiveViews;
  pending: PendingInputs;
  service: FuturesService;
}
