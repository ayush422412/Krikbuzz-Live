import jwt from 'jsonwebtoken';
import { z } from 'zod';

const duration = z.templateLiteral([z.int(), z.enum(['s', 'm', 'h', 'd'])])
  .refine((value) => /^[1-9]\d*[smhd]$/.test(value), 'Invalid JWT_EXPIRES_IN');

const claimsSchema = z.object({
  sub: z.string().regex(/^[a-f\d]{24}$/i),
  role: z.enum(['fan', 'admin']),
  exp: z.number().int(),
});

function signingSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim()) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }

  return secret;
}

export function validateJwtConfig() {
  signingSecret();
  duration.parse(process.env.JWT_EXPIRES_IN ?? '1h');
}

export function signToken(userId: string, role: string) {
  const expiresIn = duration.parse(process.env.JWT_EXPIRES_IN ?? '1h');
  return jwt.sign({ role }, signingSecret(), { subject: userId, algorithm: 'HS256', expiresIn });
}

export function verifyToken(token: string) {
  const secret = signingSecret();
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    return claimsSchema.safeParse(payload).data;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return undefined;
    throw error;
  }
}
