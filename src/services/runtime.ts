import type Database from 'better-sqlite3';

import type { Http } from '../api/http-client.js';
import { allFundingFetchers } from '../api/registry.js';

import { FuturesLoops } from './loops.js';
import { FundingMarket } from './market.js';
import { FuturesService } from './service.js';

const BOOK_TTL = 3;

export class FuturesRuntime {
  readonly market: FundingMarket;
  readonly services: Map<number, FuturesService>;
  private readonly loops: FuturesLoops;

  constructor(client: Http, db: Database.Database, userIds: Iterable<number>) {
    this.market = new FundingMarket(allFundingFetchers(client), BOOK_TTL);
    this.services = new Map(
      [...userIds].map((userId) => [userId, new FuturesService(this.market, db, userId)])
    );
    this.loops = new FuturesLoops(this.market, [...this.services.values()]);
  }

  start(): void {
    this.loops.start();
  }

  async stop(): Promise<void> {
    await this.loops.stop();
  }
}
