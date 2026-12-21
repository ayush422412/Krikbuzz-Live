import jwt from 'jsonwebtoken';

export function signToken(userId: string) {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim()) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }

  return jwt.sign({}, secret, { subject: userId, algorithm: 'HS256', expiresIn: '1h' });
}
