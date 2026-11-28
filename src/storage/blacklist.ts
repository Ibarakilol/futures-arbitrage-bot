import type Database from 'better-sqlite3';

import { SHARED_USER_ID } from '../constants/exchanges.js';

import { ensureBlacklistTable } from './database.js';

const TABLE = 'futures_blacklist_entries';

interface BlacklistRow {
  id: number;
  exchange: string;
  symbol: string;
}

export interface BlacklistEntry {
  entryId: number;
  exchange: string;
  symbol: string;
}

export class BlacklistError extends Error {}

export class Blacklist {
  private entriesList: BlacklistEntry[] = [];
  private pairs = new Set<string>();
  private symbols = new Set<string>();

  constructor(
    private readonly db: Database.Database,
    private readonly knownExchanges: ReadonlySet<string>,
    private readonly userId: number
  ) {}

  load(): void {
    ensureBlacklistTable(this.db);

    const rows = this.db
      .prepare(`SELECT id, exchange, symbol FROM ${TABLE} WHERE user_id = ? ORDER BY id`)
      .all(this.userId) as BlacklistRow[];
    const entries: BlacklistEntry[] = [];

    for (const row of rows) {
      if (!row.exchange || this.knownExchanges.has(row.exchange.toUpperCase())) {
        entries.push({ entryId: row.id, exchange: row.exchange, symbol: row.symbol });
      }
    }

    this.setEntries(entries);
  }

  entries(): BlacklistEntry[] {
    return [...this.entriesList];
  }

  isBlacklisted(exchange: string, symbol: string): boolean {
    const normalized = symbol.trim().toUpperCase();

    return (
      this.symbols.has(normalized) ||
      this.pairs.has(this.pairKey(exchange.trim().toUpperCase(), normalized))
    );
  }

  add(exchange: string, symbol: string): BlacklistEntry {
    const normalizedExchange = exchange.trim().toUpperCase();
    const normalizedSymbol = symbol.trim().toUpperCase();

    if (!normalizedSymbol) {
      throw new BlacklistError('не указан символ');
    }

    if (normalizedExchange && !this.knownExchanges.has(normalizedExchange)) {
      throw new BlacklistError(`неизвестная биржа ${normalizedExchange}`);
    }

    if (
      this.entriesList.some(
        (entry) => entry.exchange === normalizedExchange && entry.symbol === normalizedSymbol
      )
    ) {
      throw new BlacklistError('уже в чёрном списке');
    }

    const result = this.db
      .prepare(`INSERT INTO ${TABLE} (user_id, exchange, symbol) VALUES (?, ?, ?)`)
      .run(this.userId, normalizedExchange, normalizedSymbol);
    const entry: BlacklistEntry = {
      entryId: Number(result.lastInsertRowid),
      exchange: normalizedExchange,
      symbol: normalizedSymbol,
    };

    this.setEntries([...this.entriesList, entry]);

    return entry;
  }

  remove(entryId: number): void {
    this.db.prepare(`DELETE FROM ${TABLE} WHERE id = ? AND user_id = ?`).run(entryId, this.userId);
    this.setEntries(this.entriesList.filter((entry) => entry.entryId !== entryId));
  }

  adoptShared(): void {
    const rows = this.db
      .prepare(`SELECT id, exchange, symbol FROM ${TABLE} WHERE user_id = ?`)
      .all(SHARED_USER_ID) as BlacklistRow[];

    for (const row of rows) {
      try {
        this.add(row.exchange, row.symbol);
      } catch (error) {
        if (!(error instanceof BlacklistError)) {
          throw error;
        }
      }
    }
  }

  private setEntries(entries: BlacklistEntry[]): void {
    this.entriesList = entries;
    this.symbols = new Set(
      entries
        .filter((entry) => !entry.exchange.trim())
        .map((entry) => entry.symbol.trim().toUpperCase())
        .filter(Boolean)
    );
    this.pairs = new Set(
      entries
        .filter((entry) => entry.symbol.trim() && entry.exchange.trim())
        .map((entry) =>
          this.pairKey(entry.exchange.trim().toUpperCase(), entry.symbol.trim().toUpperCase())
        )
    );
  }

  private pairKey(exchange: string, symbol: string): string {
    return `${exchange}\u0000${symbol}`;
  }
}
