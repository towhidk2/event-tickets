import pino from 'pino';
import { config } from './config.js';

// Structured JSON logs to stdout, one object per line.
export const logger = pino({
  level: config.logLevel,
  base: { service: process.env.SERVICE_NAME || 'backend' },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
});
