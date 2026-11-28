export class ExchangeFeed<T> {
  readonly failures = new Map<string, string>();
  readonly items = new Map<string, T[]>();

  update(exchange: string, items: T[], error: unknown): void {
    this.items.set(exchange, error === null ? [...items] : []);

    if (error === null) {
      this.failures.delete(exchange);
    } else {
      this.failures.set(exchange, error instanceof Error ? error.message : String(error));
    }
  }

  bySymbol(symbolOf: (item: T) => string): Map<string, T[]> {
    const grouped = new Map<string, T[]>();

    for (const items of this.items.values()) {
      for (const item of items) {
        const symbol = symbolOf(item);
        const group = grouped.get(symbol);

        if (group) {
          group.push(item);
        } else {
          grouped.set(symbol, [item]);
        }
      }
    }

    return grouped;
  }
}
