import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import User from '../models/User.ts';
import { signToken } from '../utils/jwt.ts';
import type { signupSchema } from '../validators/authValidator.ts';

export class EmailConflictError extends Error {
  constructor() {
    super('Email is already registered.');
  }
}

export async function registerUser(input: z.infer<typeof signupSchema>) {
  const email = input.email.trim().toLowerCase();
  if (await User.exists({ email })) throw new EmailConflictError();

  const account = new User({
    name: input.name,
    email,
    password: await bcrypt.hash(input.password, 12),
    role: 'fan',
  });

  // Check signing configuration before committing the account.
  const id = account._id.toString();
  const token = signToken(id);
  try {
    await account.save();
  } catch (error) {
    // Another signup can claim the same email after the initial check.
    if (error instanceof Error && 'code' in error && error.code === 11000) {
      throw new EmailConflictError();
    }
    throw error;
  }

  return { token, user: { id, name: account.name, email, role: account.role } };
}
