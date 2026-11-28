import type { Bot } from 'grammy';

import type { BotContext } from '../context.js';

import { registerBlacklistHandlers } from './blacklist.js';
import { registerOpportunitiesHandlers } from './opportunities.js';
import { registerSettingsHandlers } from './settings.js';
import { registerStartHandlers } from './start.js';

export const registerHandlers = (bot: Bot<BotContext>): void => {
  registerStartHandlers(bot);
  registerOpportunitiesHandlers(bot);
  registerSettingsHandlers(bot);
  registerBlacklistHandlers(bot);
};
