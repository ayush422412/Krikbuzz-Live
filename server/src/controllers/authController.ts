import type { Request, Response } from 'express';
import { registerUser } from '../services/authService.ts';
import { signupSchema } from '../validators/authValidator.ts';

export async function signup(req: Request, res: Response) {
  const result = signupSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }

  const registration = await registerUser(result.data);
  res.status(201).json(registration);
}
