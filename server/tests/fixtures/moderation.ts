import type { TestContext } from 'node:test';
import { connectRedis, redisClient } from '../../src/config/redis.ts';

export async function moderationFixture(t: TestContext) {
  if (process.env.REDIS_URL) {
    await connectRedis();
    t.after(() => { if (redisClient?.isOpen) redisClient.destroy(); });
  }
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-only';
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  });
  const provider: {
    mode: 'allow' | 'block' | 'error' | 'malformed' | 'timeout';
    bodies: unknown[];
  } = { mode: 'allow', bodies: [] };
  const request = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url: string, options?: RequestInit) => {
    if (String(url).startsWith('http://127.0.0.1:')) return request(url, options);
    if (url !== 'https://api.openai.com/v1/moderations') throw new Error('Unexpected network request');
    provider.bodies.push(JSON.parse(String(options?.body)));
    if (provider.mode === 'error') return new Response('private provider error', { status: 503 });
    if (provider.mode === 'timeout') throw new Error('Timeout');
    if (provider.mode === 'malformed') return Response.json({ results: [{ flagged: false }] });
    const flagged = provider.mode === 'block';
    return Response.json({ results: [{ flagged, categories: {
      harassment: flagged, 'harassment/threatening': flagged, hate: false,
      'hate/threatening': false, violence: flagged, 'violence/graphic': false,
      sexual: false, 'sexual/minors': false, illicit: false, 'illicit/violent': false,
      'self-harm': false, 'self-harm/intent': false, 'self-harm/instructions': false,
    } }] });
  });
  return provider;
}
