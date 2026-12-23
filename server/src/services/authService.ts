import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import User from '../models/User.ts';
import { signToken, verifyToken } from '../utils/jwt.ts';
import type { loginSchema, signupSchema } from '../validators/authValidator.ts';

const rounds = 12;
export const hashPassword = (password: string) => bcrypt.hash(password, rounds);
// Keep bcrypt work comparable even when the email is unknown.
const dummyHash = bcrypt.hash(crypto.randomUUID(), rounds);

export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid email or password.');
  }
}

export function publicUser(account: InstanceType<typeof User>) {
  const id = account._id.toString();
  const { name, email, role } = account;
  return { id, name, email, role };
}

export async function authenticateBearer(authorization: string | undefined) {
  return (await bearerSession(authorization))?.user ?? null;
}

export async function bearerSession(authorization: string | undefined) {
  const token = /^Bearer +([^\s,]+)$/i.exec(authorization ?? '')?.[1];
  const claims = token ? verifyToken(token) : undefined;
  if (!claims) return null;

  // A signed role can be outdated. Always use the current account.
  const user = await currentUser(claims.sub);
  return user ? { user, expiresAt: claims.exp * 1000 } : null;
}

export async function currentUser(id: string) {
  const account = await User.findById(id).select('name email role');
  return account ? publicUser(account) : null;
}

function authResponse(account: InstanceType<typeof User>) {
  const user = publicUser(account);
  return { token: signToken(user.id, user.role), user };
}

export async function loginUser(input: z.infer<typeof loginSchema>) {
  const account = await User.findOne({ email: input.email }).select('+password');
  const matches = await bcrypt.compare(input.password, account?.password ?? await dummyHash);
  if (!account || !matches) throw new InvalidCredentialsError();
  return authResponse(account);
}

export class EmailConflictError extends Error {
  constructor() {
    super('Email is already registered.');
  }
}

export async function registerUser(input: z.infer<typeof signupSchema>) {
  const { email } = input;
  if (await User.exists({ email })) throw new EmailConflictError();

  const account = new User({
    name: input.name,
    email,
    password: await hashPassword(input.password),
    role: 'fan',
  });

  // Check signing configuration before committing the account.
  const response = authResponse(account);
  try {
    await account.save();
  } catch (error) {
    // Another signup can claim the same email after the initial check.
    if (error instanceof Error && 'code' in error && error.code === 11000) {
      throw new EmailConflictError();
    }
    throw error;
  }

  return response;
}
