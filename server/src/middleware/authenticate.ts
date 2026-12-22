import type { RequestHandler } from 'express';
import { authenticateBearer, type publicUser } from '../services/authService.ts';

declare global {
  namespace Express {
    interface Request {
      user?: ReturnType<typeof publicUser>;
    }
  }
}

export const authenticate: RequestHandler = async (req, res, next) => {
  const account = await authenticateBearer(req.get('Authorization'));

  if (!account) {
    res.set('WWW-Authenticate', 'Bearer');
    return next({ status: 401 });
  }

  req.user = account;
  next();
};
