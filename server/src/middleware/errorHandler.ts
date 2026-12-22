import type { ErrorRequestHandler } from 'express';
import { STATUS_CODES } from 'node:http';
import { logger } from '../utils/logger.ts';
import { EmailConflictError, InvalidCredentialsError } from '../services/authService.ts';

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (error instanceof InvalidCredentialsError && !res.headersSent) {
    return res.status(401).json({ error: error.message });
  }
  if (error instanceof EmailConflictError && !res.headersSent) {
    return res.status(409).json({ error: error.message });
  }
  const details = error && typeof error === 'object' ? error : {};
  const status = ('statusCode' in details ? details.statusCode : undefined)
    ?? ('status' in details ? details.status : undefined);
  if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 500) {
    if (res.headersSent) return next(error);
    return res.status(status).json({ error: STATUS_CODES[status] || 'Bad request' });
  }

  logger.error({ method: req.method, type: error instanceof Error ? error.name : 'Unknown' }, 'Unexpected request error');
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'Internal server error' });
};
