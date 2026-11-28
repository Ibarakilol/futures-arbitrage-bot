import type { Decimal } from 'decimal.js';

import { HOUR, MINUTE } from '../constants/units.js';

const PRICE_PRECISION = 13;
const FLOAT_DIGITS = 15;
const MINUTES_PER_HOUR = Math.trunc(HOUR / MINUTE);
const FEE_PLACES = 4;
const MIN_FEE_PLACES = 2;

export const escapeHtml = (value: string, quote = true): string => {
  const escaped = value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  if (!quote) {
    return escaped;
  }

  return escaped.replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
};

export const fee = (value: Decimal): string => {
  const text = value.toFixed(FEE_PLACES).replace(/0+$/, '');
  const fraction = text.split('.')[1] ?? '';

  return fraction.length >= MIN_FEE_PLACES ? text : value.toFixed(2);
};

// Cap precision by integer digits to avoid showing float representation noise.
export const price = (value: Decimal): string => {
  const whole = value.isFinite() ? value.abs().trunc().toFixed(0).length : 0;
  const places = Math.max(0, Math.min(PRICE_PRECISION, FLOAT_DIGITS - whole));

  return value.toFixed(places).replace(/0+$/, '').replace(/\.$/, '');
};

export const duration = (seconds: number): string => {
  if (Math.round(seconds * 10) / 10 < MINUTE) {
    return `${seconds.toFixed(1)}с`.replace('.0с', 'с');
  }

  const total = Math.round(seconds);
  const minutes = Math.trunc(total / MINUTE);
  const rest = total - minutes * MINUTE;

  if (minutes < MINUTES_PER_HOUR) {
    return `${minutes}м${rest}с`;
  }

  return `${Math.trunc(minutes / MINUTES_PER_HOUR)}ч${minutes % MINUTES_PER_HOUR}м`;
};

export const clock = (value: Date | null): string => {
  if (!value) {
    return '';
  }

  const hours = String(value.getHours()).padStart(2, '0');
  const minutes = String(value.getMinutes()).padStart(2, '0');

  return `${hours}:${minutes}`;
};

export const percent = (value: Decimal, places = 4): string => {
  const [whole = '0', fraction = ''] = value.toFixed(places).split('.');

  return `${whole}.${fraction.replace(/0+$/, '').padEnd(2, '0')}%`;
};

export const priceRange = (low: Decimal, high: Decimal, orders: number): string => {
  if (orders <= 1) {
    return `[${price(low)}](${orders})`;
  }

  return `[${price(low)}-${price(high)}](${orders})`;
};

const timesWord = (count: number): string => {
  if (count % 10 >= 2 && count % 10 <= 4 && !(count % 100 >= 12 && count % 100 <= 14)) {
    return 'раза';
  }

  return 'раз';
};

export const times = (count: number): string => `${count} ${timesWord(count)}`;

export const exchangesNotResponded = (count: number): string => {
  let word = 'бирж';
  let verb = 'не ответили';

  if (count % 10 === 1 && count % 100 !== 11) {
    word = 'биржа';
    verb = 'не ответила';
  } else if (count % 10 >= 2 && count % 10 <= 4 && !(count % 100 >= 12 && count % 100 <= 14)) {
    word = 'биржи';
  }

  return `${count} ${word} ${verb}`;
};

export const everyHours = (hours: number): string =>
  hours === 1 ? 'каждый час' : `каждые ${hours}ч`;
