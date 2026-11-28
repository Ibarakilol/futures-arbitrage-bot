import { config as loadEnv } from 'dotenv';

loadEnv({ quiet: true });

const DEFAULT_DB_PATH = 'app.db';

export interface AppSettings {
  allowedUserIds: ReadonlySet<number>;
  botToken: string;
  dbPath: string;
  proxyUrl: string;
}

const parseUserIds = (value: string | undefined): Set<number> => {
  const parts = (value ?? '').replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  const userIds = new Set<number>();

  for (const part of parts) {
    const userId = Number(part);

    if (!Number.isSafeInteger(userId)) {
      throw new Error(`ALLOWED_USER_IDS: некорректный id ${part}`);
    }

    userIds.add(userId);
  }

  return userIds;
};

export const loadSettings = (): AppSettings => {
  const botToken = process.env.BOT_TOKEN?.trim() ?? '';

  if (!botToken) {
    throw new Error('BOT_TOKEN не задан');
  }

  return {
    allowedUserIds: parseUserIds(process.env.ALLOWED_USER_IDS),
    botToken,
    dbPath: process.env.DB_PATH?.trim() || DEFAULT_DB_PATH,
    proxyUrl: process.env.PROXY_URL?.trim() ?? '',
  };
};
