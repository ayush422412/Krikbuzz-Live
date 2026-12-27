import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passwordRules } from '../src/features/auth/passwordRules.ts';

test('signup checklist reflects the required password classes', () => {
  assert.equal(passwordRules('weak').every(rule => rule.met), false);
  assert.equal(passwordRules('CricketMatch12!').every(rule => rule.met), true);
  assert.equal(passwordRules('Aa1!xxxx').every(rule => rule.met), true);
  assert.equal(passwordRules('Aa1!xxx').every(rule => rule.met), false);
  assert.equal(passwordRules('CricketMatch123').find(rule => rule.label === 'Symbol')?.met, false);
});
