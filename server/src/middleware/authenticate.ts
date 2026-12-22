import type { RequestHandler } from 'express';
import User from '../models/User.ts';
import { publicUser } from '../services/authService.ts';
import { verifyToken } from '../utils/jwt.ts';

declare global {
  namespace Express {
    interface Request {
      user?: ReturnType<typeof publicUser>;
    }
  }
}

export const authenticate: RequestHandler = async (req, res, next) => {
  const token = /^Bearer +([^\s,]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
  const claims = token ? verifyToken(token) : undefined;
  const account = claims
    ? await User.findById(claims.sub).select('name email role')
    : null;

  if (!account) {
    res.set('WWW-Authenticate', 'Bearer');
    return next({ status: 401 });
  }

  // Use the current role even if it changed after the token was issued.
  req.user = publicUser(account);
  next();
};
