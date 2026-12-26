// Run from client with CHROME_PATH set and the local Compose services running.
import '../../server/tests/safety.ts';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createServer as httpServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import mongoose from '../../server/node_modules/mongoose/index.js';
import { connectTestDatabase } from '../../server/tests/database.ts';
import { connectRedis, redisClient } from '../../server/src/config/redis.ts';
import { registerUser } from '../../server/src/services/authService.ts';
import User from '../../server/src/models/User.ts';
import { startSimulator } from '../../server/src/simulator/lifecycle.ts';
import type { attachSocketServer } from '../../server/src/sockets/index.ts';

const chrome = process.env.CHROME_PATH;
assert(chrome, 'Set CHROME_PATH');
const db = 'browser_test_' + randomUUID();
process.env.JWT_SECRET = randomUUID();
process.env.OPENAI_API_KEY = 'test-only';
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('http://127.0.0.1:')) return originalFetch(input, init);
  if (url !== 'https://api.openai.com/v1/moderations') throw new Error('External requests disabled in browser test');
  const categories = { harassment: false, 'harassment/threatening': false, hate: false,
    'hate/threatening': false, violence: false, 'violence/graphic': false, sexual: false,
    'sexual/minors': false, illicit: false, 'illicit/violent': false, 'self-harm': false,
    'self-harm/intent': false, 'self-harm/instructions': false };
  return Response.json({ results: [{ flagged: false, categories }] });
};
const backend = httpServer();
await new Promise<void>(resolve => backend.listen(0, '127.0.0.1', resolve));
const address = backend.address();
assert(address && typeof address !== 'string');
const target = 'http://127.0.0.1:' + address.port;
let finish!: (message: string) => void;
const result = new Promise<string>(resolve => { finish = resolve; });
let peerToken = '';
const vite = await createServer({
  cacheDir: 'node_modules/.vite-test-journey',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null,
    proxy: { '/api': target, '/ws-io': { target, ws: true } } },
  define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api') },
  plugins: [{ name: 'journey-controls', configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (req.url?.startsWith('/test-result/')) {
        finish(decodeURIComponent(req.url.slice('/test-result/'.length)));
        return res.end('ok');
      }
      if (req.url === '/test-peer-message') {
        const response = await fetch(target + '/api/matches/demo/chat', { method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + peerToken },
          body: JSON.stringify({ text: 'Peer message' }) });
        return res.writeHead(response.status).end();
      }
      next();
    });
  } }],
});
let simulator: ReturnType<typeof startSimulator> | undefined;
let io: ReturnType<typeof attachSocketServer> | undefined;
let child: ReturnType<typeof spawn> | undefined;
let profile: string | undefined;
let timer: NodeJS.Timeout | undefined;
try {
  await vite.listen();
  const origin = vite.resolvedUrls!.local[0].replace(/\/$/, '');
  process.env.CORS_ORIGINS = origin;
  const { default: app } = await import('../../server/src/app.ts');
  const { attachSocketServer } = await import('../../server/src/sockets/index.ts');
  backend.on('request', app);
  io = attachSocketServer(backend);
  await connectTestDatabase(db);
  if (process.env.REDIS_URL) await connectRedis();
  const admin = await registerUser({ name: 'Browser Admin', email: 'browser-admin@example.org', password: 'JourneyPassword123' });
  await User.updateOne({ _id: admin.user.id }, { role: 'admin' });
  peerToken = (await registerUser({ name: 'Browser Peer', email: 'browser-peer@example.org', password: 'JourneyPassword123' })).token;
  simulator = startSimulator(io, { always: true, idleMs: 60000, intervalMs: 500 });
  profile = await mkdtemp(join(tmpdir(), 'krikbuzz-journey-'));
  child = spawn(chrome, ['--headless', '--no-first-run', '--disable-background-networking',
    '--user-data-dir=' + profile, origin + '/tests/journey.html'], { stdio: 'ignore', windowsHide: true });
  timer = setTimeout(() => finish('timeout'), 90000);
  assert.equal(await result, 'pass');
  console.log('Browser fan, admin and live chat journeys passed');
} finally {
  clearTimeout(timer);
  if (child) {
    const closed = once(child, 'close');
    child.kill();
    await closed;
  }
  await simulator?.stop();
  await io?.close();
  backend.close();
  await vite.close();
  if (redisClient?.isOpen) redisClient.destroy();
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  globalThis.fetch = originalFetch;
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
