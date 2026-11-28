import type Database from 'better-sqlite3';
import type { Decimal } from 'decimal.js';

import { isRecord } from '../api/parsing.js';
import { decimal } from '../utils/decimal.js';

import { ensureSettingsTable, transaction } from './database.js';

interface SettingsRow {
  data: string;
}

export class SettingsStore {
  constructor(private readonly db: Database.Database) {}

  load(): void {
    ensureSettingsTable(this.db);
  }

  read(scope: string): Record<string, unknown> {
    const row = this.db
      .prepare('SELECT data FROM settings WHERE scope = ? ORDER BY id DESC LIMIT 1')
      .get(scope) as SettingsRow | undefined;

    if (!row) {
      return {};
    }

    try {
      const data: unknown = JSON.parse(row.data);

      return isRecord(data) ? data : {};
    } catch {
      return {};
    }
  }

  write(scope: string, values: Record<string, unknown>): void {
    transaction(this.db, () => {
      this.db.prepare('DELETE FROM settings WHERE scope = ?').run(scope);
      this.db
        .prepare('INSERT INTO settings (scope, data) VALUES (?, ?)')
        .run(scope, JSON.stringify(values));
    });
  }
}

export const savedNumber = (values: Record<string, unknown>, key: string): number | null => {
  const value = values[key];

  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

export const savedDecimal = (values: Record<string, unknown>, key: string): Decimal | null => {
  const value = values[key];

  if (typeof value !== 'number' && typeof value !== 'string') {
    return null;
  }

  try {
    const parsed = decimal(value);

    return parsed.isFinite() && Number.isFinite(parsed.toNumber()) ? parsed : null;
  } catch {
    return null;
  }
};

export const savedNames = (
  values: Record<string, unknown>,
  key: string,
  known: ReadonlySet<string>
): Set<string> | null => {
  const value = values[key];

  if (!Array.isArray(value)) {
    return null;
  }

  return new Set(
    value.filter((name): name is string => typeof name === 'string' && known.has(name))
  );
};
