import type Database from 'better-sqlite3';
import type { Decimal } from 'decimal.js';

import { DEFAULT_EXCHANGES, FUTURES_TAKER_FEES } from '../constants/exchanges.js';
import { MINUTE } from '../constants/units.js';
import type { EnrichedFuturesOpportunity } from '../interfaces/futures.js';
import { Blacklist } from '../storage/blacklist.js';
import { savedDecimal, savedNames, savedNumber, SettingsStore } from '../storage/settings.js';
import { decimal } from '../utils/decimal.js';

import { clampLeverage } from './funding.js';
import type { FundingMarket } from './market.js';
import type { ExchangeRoles } from './roles.js';
import { FuturesScanner, KEY_PARTS, TOP_N } from './scanner.js';

const DEFAULT_VOLUME = decimal(2000);
const DEFAULT_LEVERAGE = 3;
const DEFAULT_ENTRY_MIN_PROFIT = decimal('0.5');

const SETTINGS_SCOPE = 'futures';

const ENTRY_WINDOW = 10 * MINUTE;
const ENTRY_MIN_LEAD = MINUTE;

const isPinnable = (key: unknown, known: ReadonlySet<string>): boolean => {
  if (typeof key !== 'string') {
    return false;
  }

  const parts = key.split(':');

  return parts.length === KEY_PARTS && known.has(parts[1]) && known.has(parts[2]);
};

export const openStorage = (db: Database.Database, userId: number): [Blacklist, SettingsStore] => {
  const known = new Set(Object.keys(FUTURES_TAKER_FEES).map((name) => name.toUpperCase()));
  const blacklist = new Blacklist(db, known, userId);
  const settings = new SettingsStore(db);

  blacklist.load();
  settings.load();

  return [blacklist, settings];
};

export class FuturesSettings {
  alerts = true;
  entryMinProfit = DEFAULT_ENTRY_MIN_PROFIT;
  leverage = DEFAULT_LEVERAGE;
  roles: ExchangeRoles = {
    buy: DEFAULT_EXCHANGES,
    sell: DEFAULT_EXCHANGES,
  };
  volume = DEFAULT_VOLUME;

  applyVolume(volume: Decimal): Decimal {
    if (volume.gt(0) && volume.isFinite()) {
      this.volume = volume;
    }

    return this.volume;
  }

  applyLeverage(leverage: number): number {
    this.leverage = clampLeverage(leverage);

    return this.leverage;
  }

  setEntryMinProfit(minProfit: Decimal): void {
    if (minProfit.gte(0) && minProfit.isFinite()) {
      this.entryMinProfit = minProfit;
    }
  }
}

export class FuturesService {
  readonly blacklist: Blacklist;
  readonly market: FundingMarket;
  readonly opportunities: FuturesScanner;
  readonly settings = new FuturesSettings();
  private readonly saved: SettingsStore;
  private readonly scope: string;

  constructor(market: FundingMarket, db: Database.Database, userId: number) {
    this.market = market;
    this.scope = `${SETTINGS_SCOPE}:${userId}`;

    const [blacklist, saved] = openStorage(db, userId);

    this.blacklist = blacklist;
    this.saved = saved;
    this.opportunities = new FuturesScanner(TOP_N, DEFAULT_VOLUME, DEFAULT_LEVERAGE, market);
    this.opportunities.roles = this.roles;
    this.opportunities.excluded = (exchange, symbol) =>
      this.blacklist.isBlacklisted(exchange, symbol);
    this.restoreSettings();
  }

  get roles(): ExchangeRoles {
    return this.settings.roles;
  }

  setRoles(long: ReadonlySet<string>, short: ReadonlySet<string>): void {
    this.settings.roles = { buy: long, sell: short };
    this.opportunities.roles = this.roles;
  }

  applyVolume(volume: Decimal): Decimal {
    const applied = this.settings.applyVolume(volume);

    this.opportunities.setVolume(applied);

    return applied;
  }

  applyLeverage(leverage: number): number {
    const applied = this.settings.applyLeverage(leverage);

    this.opportunities.setLeverage(applied);

    return applied;
  }

  pin(key: string): void {
    this.opportunities.pin(key);
    this.saveSettings();
  }

  unpin(key: string): void {
    this.opportunities.unpin(key);
    this.saveSettings();
  }

  meetsThresholds(item: EnrichedFuturesOpportunity): boolean {
    return item.netProfit.gte(this.settings.entryMinProfit);
  }

  qualifiesForEntry(item: EnrichedFuturesOpportunity, now: Date = new Date()): boolean {
    const eventAt = item.opportunity.nextEventAt;

    if (item.opportunity.firstTickProfit.lte(0) || !eventAt) {
      return false;
    }

    if (!this.meetsThresholds(item)) {
      return false;
    }

    const left = (eventAt.getTime() - now.getTime()) / 1000;

    return left > ENTRY_MIN_LEAD && left <= ENTRY_WINDOW;
  }

  async refreshOpportunities(): Promise<void> {
    this.opportunities.roles = this.roles;
    await this.opportunities.topOpportunities();
  }

  saveSettings(): void {
    this.saved.write(this.scope, {
      alerts: this.settings.alerts,
      entry_min_profit: this.settings.entryMinProfit.toString(),
      leverage: this.settings.leverage,
      long: [...this.settings.roles.buy].sort(),
      pinned: this.opportunities.pinnedOpportunities().map(([key]) => key),
      short: [...this.settings.roles.sell].sort(),
      volume: this.settings.volume.toString(),
    });
  }

  private restoreSettings(): void {
    let saved = this.saved.read(this.scope);
    const seeded = Object.keys(saved).length === 0;

    if (seeded) {
      saved = this.saved.read(SETTINGS_SCOPE);
      this.blacklist.adoptShared();
    }

    if (Object.keys(saved).length > 0) {
      this.applySaved(saved);
    }

    if (seeded) {
      this.saveSettings();
    }
  }

  private applySaved(saved: Record<string, unknown>): void {
    const volume = savedDecimal(saved, 'volume');

    if (volume !== null) {
      this.applyVolume(volume);
    }

    const leverage = savedNumber(saved, 'leverage');

    if (leverage !== null) {
      this.applyLeverage(Math.trunc(leverage));
    }

    const entry = savedDecimal(saved, 'entry_min_profit');

    if (entry !== null) {
      this.settings.setEntryMinProfit(entry);
    }

    if (typeof saved.alerts === 'boolean') {
      this.settings.alerts = saved.alerts;
    }

    const known = this.market.names;
    const pinned = saved.pinned;

    if (Array.isArray(pinned)) {
      this.opportunities.setPinned(pinned.filter((key) => isPinnable(key, known)));
    }

    const long = savedNames(saved, 'long', known);
    const short = savedNames(saved, 'short', known);

    if (long && short) {
      this.setRoles(long, short);
    }
  }
}
