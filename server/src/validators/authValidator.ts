import { z } from 'zod';

const email = z.string('Email is required.').trim().toLowerCase()
  .pipe(z.email('Enter a valid email address.'));
const password = z.string('Password is required.').min(1, 'Password is required.');

export const signupSchema = z.strictObject({
  name: z.string('Name is required.').trim().min(1, 'Name is required.'),
  email,
  password: password.min(8, 'Password must be at least 8 characters.')
    .refine((value) => Buffer.byteLength(value) <= 72, 'Password must be at most 72 bytes.'),
});

export const loginSchema = z.strictObject({ email, password });
