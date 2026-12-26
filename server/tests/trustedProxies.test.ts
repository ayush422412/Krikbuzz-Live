import assert from 'node:assert/strict';
import test from 'node:test';
import { trustedProxies } from '../src/config/trustedProxies.ts';

test('proxy trust accepts explicit addresses and rejects broad or invalid values', () => {
  assert.deepEqual(trustedProxies(''), []);
  assert.deepEqual(trustedProxies('127.0.0.1, 10.0.0.0/8, ::1'), ['127.0.0.1', '10.0.0.0/8', '::1']);
  for (const input of ['true', '*', '0.0.0.0/0', '::/0', '127.0.0.1/33', 'localhost', '127.0.0.1,']) {
    assert.throws(() => trustedProxies(input));
  }
});
