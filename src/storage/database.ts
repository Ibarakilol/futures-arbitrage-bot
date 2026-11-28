import Database from 'better-sqlite3';

const SETTINGS_TABLE = 'settings';
const BLACKLIST_TABLE = 'futures_blacklist_entries';

interface ColumnSpec {
  defaultValue: string;
  definition: string;
  name: string;
}

interface TableInfoRow {
  name: string;
}

const SETTINGS_COLUMNS: readonly ColumnSpec[] = [
  { defaultValue: "''", definition: 'TEXT NOT NULL', name: 'scope' },
  { defaultValue: "''", definition: 'TEXT NOT NULL', name: 'data' },
];

const BLACKLIST_COLUMNS: readonly ColumnSpec[] = [
  { defaultValue: '0', definition: 'INTEGER NOT NULL', name: 'user_id' },
  { defaultValue: "''", definition: 'TEXT NOT NULL', name: 'exchange' },
  { defaultValue: "''", definition: 'TEXT NOT NULL', name: 'symbol' },
];

const SETTINGS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL DEFAULT ''
  )
`;

const BLACKLIST_SCHEMA = `
  CREATE TABLE IF NOT EXISTS futures_blacklist_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL DEFAULT 0,
    exchange TEXT NOT NULL DEFAULT '',
    symbol TEXT NOT NULL DEFAULT ''
  )
`;

const ensureTable = (
  db: Database.Database,
  table: string,
  schema: string,
  columns: readonly ColumnSpec[]
): void => {
  db.exec(schema);

  const tableInfo = db.prepare(`PRAGMA table_info(${table})`).all() as TableInfoRow[];
  const existing = new Set(tableInfo.map((column) => column.name));

  for (const column of columns) {
    if (!existing.has(column.name)) {
      db.exec(
        `ALTER TABLE ${table} ADD COLUMN ${column.name} ${column.definition} DEFAULT ${column.defaultValue}`
      );
    }
  }
};

export const ensureSettingsTable = (db: Database.Database): void =>
  ensureTable(db, SETTINGS_TABLE, SETTINGS_SCHEMA, SETTINGS_COLUMNS);

export const ensureBlacklistTable = (db: Database.Database): void =>
  ensureTable(db, BLACKLIST_TABLE, BLACKLIST_SCHEMA, BLACKLIST_COLUMNS);

export const connect = (path: string): Database.Database => new Database(path);

export const transaction = <T>(db: Database.Database, run: () => T): T => {
  const wrapped = db.transaction(run);

  return wrapped();
};
