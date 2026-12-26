import assert from 'node:assert/strict';
import test from 'node:test';
import { reserveAuthRequest, reserveLogin } from '../src/services/rateLimit.ts';

test('login rate limit allows ten failed attempts and releases a successful login slot', async () => {
  const previous = process.env.REDIS_URL;
  delete process.env.REDIS_URL;
  const email = `rate-limit-${crypto.randomUUID()}@example.test`;
  const releases: Array<() => Promise<void>> = [];
  try {
    for (let index = 0; index < 10; index += 1) {
      const result = await reserveLogin(email);
      assert.equal(result.status, 'reserved');
      if (result.status === 'reserved') releases.push(result.release);
    }
    const limited = await reserveLogin(email);
    assert.equal(limited.status, 'limited');
    if (limited.status === 'limited') assert.ok(limited.retryAfter > 0);

    await releases[0]();
    const admitted = await reserveLogin(email);
    assert.equal(admitted.status, 'reserved');
    if (admitted.status === 'reserved') releases.push(admitted.release);
  } finally {
    await Promise.all(releases.map((release) => release()));
    if (previous === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = previous;
  }
});

test('authentication requests are limited per peer address', async () => {
  const previous = process.env.REDIS_URL;
  delete process.env.REDIS_URL;
  const address = crypto.randomUUID();
  const releases: Array<() => Promise<void>> = [];
  try {
    for (let i = 0; i < 120; i++) {
      const result = await reserveAuthRequest(address);
      assert.equal(result.status, 'reserved');
      if (result.status === 'reserved') releases.push(result.release);
    }
    assert.equal((await reserveAuthRequest(address)).status, 'limited');
    const other = await reserveAuthRequest(crypto.randomUUID());
    assert.equal(other.status, 'reserved');
    if (other.status === 'reserved') releases.push(other.release);
  } finally {
    await Promise.all(releases.map(release => release()));
    if (previous === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = previous;
  }
});
