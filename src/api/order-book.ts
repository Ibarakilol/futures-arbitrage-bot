import type { BookKey, OrderBookLevel } from '../interfaces/order-book.js';

export const bookKeyOf = (key: BookKey): string => `${key.exchange}\u0000${key.rawSymbol}`;

export const validLevels = (levels: OrderBookLevel[]): boolean =>
  levels.length > 0 &&
  levels.every(
    (level) =>
      level.price.isFinite() && level.qty.isFinite() && level.price.gt(0) && level.qty.gt(0)
  );
