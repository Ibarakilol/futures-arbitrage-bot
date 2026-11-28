import { setTimeout as delay } from 'node:timers/promises';

import { PROXY_EXCHANGES } from '../constants/exchanges.js';
import type { OrderBook } from '../interfaces/order-book.js';

import type { Headers, Http, HttpResponse } from './http-client.js';
import { asString, isRecord } from './parsing.js';

const BUSY_RETRIES = 2;
const BUSY_WAIT_MS = 1_000;

const HTTP_ERROR = 400;

export interface OrderBookFetcher {
  readonly name: string;
  readonly requestInterval?: number;
  fetchOrderBook(rawSymbol: string): Promise<OrderBook>;
}

export class ExchangeError extends Error {}

export class ExchangeBusy extends ExchangeError {}

export class Exchange {
  readonly busyCodes: ReadonlySet<unknown> = new Set();
  readonly codeField: string = 'code';
  readonly errorField: string = 'msg';
  readonly name: string = '';
  readonly okCode: unknown = 0;
  readonly requestInterval: number = 0;

  constructor(protected readonly client: Http) {}

  get useProxy(): boolean {
    return PROXY_EXCHANGES.has(this.name);
  }

  protected async json(
    url: string,
    headers?: Headers,
    retry = false,
    useProxy?: boolean
  ): Promise<unknown> {
    const proxy = useProxy ?? this.useProxy;
    const request = (target: string): Promise<HttpResponse> =>
      retry
        ? this.client.getWithRetry(target, headers, proxy)
        : this.client.get(target, headers, proxy);

    for (let attempt = 0; attempt < BUSY_RETRIES; attempt += 1) {
      try {
        return this.decoded(await request(url));
      } catch (error) {
        if (!(error instanceof ExchangeBusy)) {
          throw error;
        }

        await delay(BUSY_WAIT_MS * (attempt + 1));
      }
    }

    return this.decoded(await request(url));
  }

  protected decoded(response: HttpResponse): unknown {
    this.check(response.data);

    if (response.status >= HTTP_ERROR) {
      throw new ExchangeError(`${this.name}: HTTP ${response.status}`);
    }

    return response.data;
  }

  protected check(payload: unknown): void {
    if (!isRecord(payload)) {
      return;
    }

    const code = payload[this.codeField] ?? null;

    if (code === this.okCode) {
      return;
    }

    const message = asString(payload[this.errorField]);
    const Failure = this.busyCodes.has(code) ? ExchangeBusy : ExchangeError;

    throw new Failure(`${this.name}: код ${String(code)} ${message}`.trimEnd());
  }
}
