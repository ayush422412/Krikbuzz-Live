import type { Request, Response } from 'express';
import { loginUser, registerUser } from '../services/authService.ts';
import { loginSchema, signupSchema } from '../validators/authValidator.ts';

export function me(req: Request, res: Response) {
  res.set('Cache-Control', 'no-store').json(req.user);
}

export function adminTest(_req: Request, res: Response) {
  res.set('Cache-Control', 'no-store').json({ message: 'Admin access granted.' });
}

export async function login(req: Request, res: Response) {
  const result = loginSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }
  res.json(await loginUser(result.data));
}

export async function signup(req: Request, res: Response) {
  const result = signupSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }

  const registration = await registerUser(result.data);
  res.status(201).json(registration);
}
