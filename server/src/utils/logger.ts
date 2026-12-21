import pino from 'pino';

const development = (process.env.NODE_ENV || 'development') === 'development';

export const logger = pino({
  level: process.env.LOG_LEVEL || (development ? 'debug' : 'info'),
  redact: ['password', 'token', 'secret', 'authorization', 'cookie'],
  transport: development ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
});
