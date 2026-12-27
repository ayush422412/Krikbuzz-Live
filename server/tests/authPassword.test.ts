import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginSchema, signupSchema } from '../src/validators/authValidator.ts';

test('registration requires a strong password and respects bcrypt byte limits', () => {
  const signup = (password: string) => signupSchema.safeParse({ name: 'Fan', email: 'fan@example.org', password });
  for (const weak of ['Short1!', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoNumbersHere!', 'NoSymbol12345', 'Aa1!' + 'é'.repeat(35)]) {
    assert.equal(signup(weak).success, false);
  }
  assert.equal(signup('CricketMatch12!').success, true);
  assert.equal(signup('Aa1!xxxx').success, true);
  assert.equal(signup('Aa1!xxx').success, false);
  assert.equal(signup('Aa1!' + 'x'.repeat(68)).success, true);
  assert.equal(signup('Aa1!' + 'x'.repeat(69)).success, false);
});

test('registration requires a valid email with @', () => {
  const input = { name: 'Fan', password: 'Aa1!xxxx' };
  assert.equal(signupSchema.safeParse({ ...input, email: 'fanexample.org' }).success, false);
  assert.equal(signupSchema.safeParse({ ...input, email: 'fan@' }).success, false);
  assert.equal(signupSchema.safeParse({ ...input, email: 'fan@example.org' }).success, true);
});

test('existing accounts can still log in with older passwords', () => {
  assert.equal(loginSchema.safeParse({ email: 'fan@example.org', password: 'oldpass' }).success, true);
});
