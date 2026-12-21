import { STATUS_CODES } from 'node:http';
import { logger } from '../utils/logger.js';

export function errorHandler(error, req, res, next) {
  const status = error.statusCode ?? error.status;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    if (res.headersSent) return next(error);
    return res.status(status).json({ error: STATUS_CODES[status] || 'Bad request' });
  }

  logger.error({ method: req.method, type: error.name }, 'Unexpected request error');
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'Internal server error' });
}
