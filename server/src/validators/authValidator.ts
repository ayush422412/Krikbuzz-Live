import { z } from 'zod';

const email = z.string('Email is required.').trim().toLowerCase()
  .refine(value => value.includes('@'), 'Enter a valid email address.')
  .pipe(z.email('Enter a valid email address.'));
const password = z.string('Password is required.').min(1, 'Password is required.')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Password must be at most 72 bytes.');

const strongPassword = password
  .refine(value => value.length >= 8, 'Password must be at least 8 characters.')
  .refine(value => /[a-z]/.test(value), 'Password must include a lowercase letter.')
  .refine(value => /[A-Z]/.test(value), 'Password must include an uppercase letter.')
  .refine(value => /[0-9]/.test(value), 'Password must include a number.')
  .refine(value => /[^A-Za-z0-9\s]/.test(value), 'Password must include a symbol.');

export const signupSchema = z.strictObject({
  name: z.string('Name is required.').trim().min(1, 'Name is required.'),
  email,
  password: strongPassword,
});

export const loginSchema = z.strictObject({ email, password });
