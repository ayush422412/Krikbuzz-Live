import type { Request, Response } from 'express';
import { InvalidCredentialsError, loginUser, registerUser } from '../services/authService.ts';
import { reserveAuthRequest, reserveLogin } from '../services/rateLimit.ts';
import { loginSchema, signupSchema } from '../validators/authValidator.ts';

export function me(req: Request, res: Response) {
  res.set('Cache-Control', 'no-store').json(req.user);
}

export function adminTest(_req: Request, res: Response) {
  res.set('Cache-Control', 'no-store').json({ message: 'Admin access granted.' });
}

async function allowAuthRequest(req: Request, res: Response) {
  // Express does not trust forwarded addresses by default.
  const admission = await reserveAuthRequest(req.ip || req.socket.remoteAddress || 'unknown');
  if (admission.status === 'limited') {
    res.set('Retry-After', String(admission.retryAfter)).status(429)
      .json({ error: 'Too many authentication requests. Try again later.' });
    return false;
  }
  if (admission.status === 'unavailable') {
    res.status(503).json({ error: 'Authentication is temporarily unavailable.' });
    return false;
  }
  return true;
}

export async function login(req: Request, res: Response) {
  const result = loginSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }
  if (!await allowAuthRequest(req, res)) return;
  const admission = await reserveLogin(result.data.email);
  if (admission.status === 'limited') {
    res.set('Retry-After', String(admission.retryAfter));
    return res.status(429).json({ error: 'Too many login attempts. Try again later.' });
  }
  if (admission.status === 'unavailable') {
    return res.status(503).json({ error: 'Login is temporarily unavailable.' });
  }
  try {
    const response = await loginUser(result.data);
    await admission.release();
    res.set('Cache-Control', 'no-store').json(response);
  } catch (error) {
    if (!(error instanceof InvalidCredentialsError)) await admission.release();
    throw error;
  }
}

export async function signup(req: Request, res: Response) {
  const result = signupSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }
  if (!await allowAuthRequest(req, res)) return;

  const registration = await registerUser(result.data);
  res.status(201).json(registration);
}
