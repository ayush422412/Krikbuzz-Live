import jwt from 'jsonwebtoken';
import { z } from 'zod';

const duration = z.templateLiteral([z.int(), z.enum(['s', 'm', 'h', 'd'])])
  .refine((value) => /^[1-9]\d*[smhd]$/.test(value), 'Invalid JWT_EXPIRES_IN');

export function signToken(userId: string, role: string) {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim()) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }

  const expiresIn = duration.parse(process.env.JWT_EXPIRES_IN ?? '1h');
  return jwt.sign({ role }, secret, { subject: userId, algorithm: 'HS256', expiresIn });
}
