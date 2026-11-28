import type { Bot } from 'grammy';
import type { BotCommand } from 'grammy/types';

import type { BotContext } from '../context.js';

export const COMMANDS: BotCommand[] = [
  { command: 'opportunities', description: 'Закреплённые и лучшие сделки' },
  { command: 'settings', description: 'Лимит входа, плечо, биржи' },
  { command: 'blacklist', description: 'Чёрный список монет' },
];

export const registerStartHandlers = (bot: Bot<BotContext>): void => {
  bot.command(['start', 'help'], async (ctx) => {
    const lines = COMMANDS.map((command) => `/${command.command} — ${command.description}`);

    await ctx.reply('Арбитражный бот: фандинг на фьючерсах.\n\n' + lines.join('\n'));
  });
};
