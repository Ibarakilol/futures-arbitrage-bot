import { setTimeout as delay } from 'node:timers/promises';

import axios, { type AxiosInstance, type CreateAxiosDefaults } from 'axios';
import { ProxyAgent } from 'proxy-agent';

const DEFAULT_TIMEOUT_MS = 25_000;
const RETRY_COUNT = 2;
const RETRY_WAIT_MS = 2_000;
const RETRY_MAX_WAIT_MS = 6_000;

const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;

export type Headers = Record<string, string> | undefined;

export interface HttpResponse {
  data: unknown;
  status: number;
}

export interface Http {
  get(url: string, headers?: Headers, useProxy?: boolean): Promise<HttpResponse>;
  getWithRetry(url: string, headers?: Headers, useProxy?: boolean): Promise<HttpResponse>;
}

const isRetryable = (status: number): boolean =>
  status >= SERVER_ERROR || status === TOO_MANY_REQUESTS;

export class HttpClient implements Http {
  private readonly client: AxiosInstance;
  private readonly proxyAgent: ProxyAgent | undefined;
  private readonly proxyClient: AxiosInstance;

  constructor(timeoutMs: number = DEFAULT_TIMEOUT_MS, proxyUrl?: string) {
    const baseConfig: CreateAxiosDefaults = {
      proxy: false,
      timeout: timeoutMs,
      validateStatus: () => true,
    };

    this.client = axios.create(baseConfig);

    if (!proxyUrl) {
      this.proxyAgent = undefined;
      this.proxyClient = this.client;

      return;
    }

    this.proxyAgent = new ProxyAgent({ getProxyForUrl: () => proxyUrl });
    this.proxyClient = axios.create({
      ...baseConfig,
      httpAgent: this.proxyAgent,
      httpsAgent: this.proxyAgent,
    });
  }

  get(url: string, headers?: Headers, useProxy = false): Promise<HttpResponse> {
    return this.request(url, headers, 0, useProxy);
  }

  getWithRetry(url: string, headers?: Headers, useProxy = false): Promise<HttpResponse> {
    return this.request(url, headers, RETRY_COUNT, useProxy);
  }

  close(): void {
    this.proxyAgent?.destroy();
  }

  private async request(
    url: string,
    headers: Headers,
    attemptsLeft: number,
    useProxy: boolean
  ): Promise<HttpResponse> {
    const client = useProxy ? this.proxyClient : this.client;
    let remaining = attemptsLeft;
    let wait = RETRY_WAIT_MS;

    while (true) {
      try {
        const response = await client.get<unknown>(url, { headers });

        if (remaining <= 0 || !isRetryable(response.status)) {
          return response;
        }
      } catch (error) {
        if (remaining <= 0 || !axios.isAxiosError(error)) {
          throw error;
        }
      }

      await delay(wait);
      wait = Math.min(wait * 2, RETRY_MAX_WAIT_MS);
      remaining -= 1;
    }
  }
}
