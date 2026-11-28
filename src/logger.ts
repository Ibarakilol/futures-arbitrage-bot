import log4js, { type Logger } from 'log4js';

const PATTERN = '%d{yyyy-MM-dd hh:mm:ss.SSS} %p %c: %m';

log4js.configure({
  appenders: {
    out: {
      layout: { pattern: PATTERN, type: 'pattern' },
      type: 'stdout',
    },
  },
  categories: {
    default: { appenders: ['out'], level: 'info' },
  },
});

export const logger = (category: string): Logger => log4js.getLogger(category);
