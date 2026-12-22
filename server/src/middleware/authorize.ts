import type { Request, RequestHandler } from 'express';

type Role = NonNullable<Request['user']>['role'];

export function authorize(...roles: [Role, ...Role[]]): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      res.set('WWW-Authenticate', 'Bearer');
      return next({ status: 401 });
    }
    if (!roles.includes(req.user.role)) return next({ status: 403 });
    next();
  };
}
