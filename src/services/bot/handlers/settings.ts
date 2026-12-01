import type { Decimal } from 'decimal.js';
import type { Bot } from 'grammy';
import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';

import { decimal } from '../../../utils/decimal.js';
import { MAX_LEVERAGE, MIN_LEVERAGE } from '../../funding.js';
import type { FuturesService } from '../../service.js';
import type { BotContext } from '../context.js';
import { editText } from '../messages.js';

const LABELS: Record<string, string> = {
  leverage: `макс. плечо (${MIN_LEVERAGE}–${MAX_LEVERAGE}):`,
  min_profit: 'мин. прибыль в $:',
  volume: 'лимит входа в $:',
};

const SETTING_FIELDS = [
  { field: 'volume', label: '💵 Лимит входа' },
  { field: 'leverage', label: '📈 Плечо' },
  { field: 'min_profit', label: '💰 Мин. прибыль' },
] as const;

const parseNumber = (value: string): Decimal | null => {
  const text = value.trim().replace(/,/g, '.');

  if (!text) {
    return null;
  }

  try {
    const parsed = decimal(text);

    return parsed.isFinite() && Number.isFinite(parsed.toNumber()) ? parsed : null;
  } catch {
    return null;
  }
};

const formatSettingsText = (service: FuturesService): string => {
  const settings = service.settings;

  return (
    '⚙️ <b>Настройки</b>\n\n' +
    `Лимит входа: $${settings.volume.toFixed(2)}\n` +
    `Макс. плечо: ${settings.leverage}×\n` +
    `Мин. прибыль: $${settings.entryMinProfit.toFixed(2)}\n` +
    `Уведомления: ${settings.alerts ? 'включены' : 'выключены'} (за 10 минут до выплаты)\n` +
    `Объём на каждую ногу: $${settings.volume.mul(settings.leverage).toFixed(2)}`
  );
};

const buildSettingsKeyboard = (service: FuturesService): InlineKeyboardMarkup => {
  const roles = service.roles;
  const rows: InlineKeyboardButton[][] = [
    SETTING_FIELDS.map(({ field, label }) => ({
      callback_data: `set:${field}`,
      text: label,
    })),
    [
      {
        callback_data: 'alerts:toggle',
        text: `🔔 Уведомления: ${service.settings.alerts ? 'вкл ✅' : 'выкл ❌'}`,
      },
    ],
  ];

  for (const fetcher of service.market.fetchers) {
    const name = fetcher.name;

    rows.push([
      {
        callback_data: `role:long:${name}`,
        text: `${name} · Лонг ${roles.buy.has(name) ? '✅' : '❌'}`,
      },
      {
        callback_data: `role:short:${name}`,
        text: `Шорт ${roles.sell.has(name) ? '✅' : '❌'}`,
      },
    ]);
  }

  return { inline_keyboard: rows };
};

const applyValue = (service: FuturesService, field: string, value: Decimal): boolean => {
  if (field === 'volume' && value.gt(0)) {
    service.applyVolume(value);
  } else if (field === 'leverage' && value.gte(MIN_LEVERAGE)) {
    service.applyLeverage(value.trunc().toNumber());
  } else if (field === 'min_profit' && value.gte(0)) {
    service.settings.setEntryMinProfit(value);
  } else {
    return false;
  }

  service.saveSettings();

  return true;
};

export const registerSettingsHandlers = (bot: Bot<BotContext>): void => {
  bot.command('settings', async (ctx) => {
    await ctx.reply(formatSettingsText(ctx.service), {
      reply_markup: buildSettingsKeyboard(ctx.service),
    });
  });

  bot.callbackQuery(/^set:/, async (ctx) => {
    const field = ctx.callbackQuery.data.slice('set:'.length);

    if (field in LABELS && ctx.callbackQuery.message) {
      ctx.pending.ask(ctx.from.id, field);
      await ctx.reply(`Укажите ${LABELS[field]}`);
    }

    await ctx.answerCallbackQuery();
  });

  bot.on('message:text', async (ctx, next) => {
    const field = ctx.pending.peek(ctx.from.id);

    if (!field || !(field in LABELS)) {
      await next();

      return;
    }

    const value = parseNumber(ctx.message.text);

    if (value === null || !applyValue(ctx.service, field, value)) {
      await ctx.reply('Некорректное значение. Отправьте число');

      return;
    }

    ctx.pending.cancel(ctx.from.id);

    await ctx.reply('✅ Сохранено\n\n' + formatSettingsText(ctx.service), {
      reply_markup: buildSettingsKeyboard(ctx.service),
    });
  });

  bot.callbackQuery('alerts:toggle', async (ctx) => {
    ctx.service.settings.alerts = !ctx.service.settings.alerts;
    ctx.service.saveSettings();

    await editText(ctx, formatSettingsText(ctx.service), buildSettingsKeyboard(ctx.service));
  });

  bot.callbackQuery(/^role:/, async (ctx) => {
    const [, side, name] = ctx.callbackQuery.data.split(':', 3);
    const long = new Set(ctx.service.roles.buy);
    const short = new Set(ctx.service.roles.sell);

    if (name && ctx.service.market.names.has(name) && (side === 'long' || side === 'short')) {
      const target = side === 'long' ? long : short;

      if (target.has(name)) {
        target.delete(name);
      } else {
        target.add(name);
      }

      ctx.service.setRoles(long, short);
      ctx.service.saveSettings();
    }

    await editText(ctx, formatSettingsText(ctx.service), buildSettingsKeyboard(ctx.service));
  });
};
