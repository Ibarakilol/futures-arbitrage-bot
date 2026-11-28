import type { BookKey, OrderBookLevel } from '../interfaces/order-book.js';
export const bookKeyOf = (key: BookKey): string => `${key.exchange}\u0000${key.rawSymbol}`;

export const validLevels = (levels: OrderBookLevel[]): boolean =>
  levels.length > 0 &&
  levels.every(
    (level) =>
      Number.isFinite(level.price) && Number.isFinite(level.qty) && level.price > 0 && level.qty > 0
  );
