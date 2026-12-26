// Run from client with CHROME_PATH set to a local Chrome executable.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type { Connect } from 'vite';
import { Server } from '../../server/node_modules/socket.io/dist/index.js';

const chrome = process.env.CHROME_PATH;
assert(chrome, 'Set CHROME_PATH');
const vite = await createServer({
  cacheDir: 'node_modules/.vite-test-browser',
  plugins: [{ name: 'fixture-api', configureServer(server) { server.middlewares.use(handle); } }],
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, open: false },
  define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api') },
});
const io = new Server(vite.httpServer!, { path: '/ws-io' });
let connections = 0;
let ready = false;
let attempts = 0;
let questions = 0;
let finish: (message: string) => void;
const line = (deliverySeq: number) => ({ matchId: 'demo', innings: 1, deliverySeq, text: 'Call ' + deliverySeq });
io.on('connection', socket => {
  connections++;
  socket.emit('replay:complete', { matchId: 'demo', seq: 3 });
});
async function handle(req: Connect.IncomingMessage, res: import('node:http').ServerResponse, next: Connect.NextFunction) {
  const url = req.url!;
  if (url.startsWith('/result/')) {
    res.end('ok');
    finish(decodeURIComponent(url.slice(8)));
    return;
  }
  if (url === '/publish') {
    for (const socket of io.sockets.sockets.values()) {
      ready = true;
      socket.emit('commentary:update', line(2));
      socket.emit('commentary:update', line(2));
      socket.emit('commentary:update', { ...line(3), matchId: 'other', text: 'Foreign' });
      socket.emit('innings:summary', { matchId: 'demo', innings: 1, status: 'completed' });
    }
    return res.end('ok');
  }
  if (url === '/cut') {
    io.disconnectSockets(true);
    return res.end('ok');
  }
  if (!url.startsWith('/api/')) return next();
  res.setHeader('Content-Type', 'application/json');
  if (url === '/api/push/config') return res.end(JSON.stringify({ publicKey: 'test' }));
  if (url === '/api/push/status') return res.end(JSON.stringify({ subscribed: false }));
  if (url === '/api/push/subscribe') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    if (input.matchId !== 'demo' || input.userId || !(input.subscription?.endpoint || input.endpoint)) {
      return res.writeHead(400).end('{}');
    }
    if (++attempts === 1) return res.writeHead(503).end('{}');
    return res.end(JSON.stringify({ subscribed: req.method === 'POST' }));
  }
  if (url.includes('/commentary')) return res.end(JSON.stringify({
    commentary: url.includes('/other/') ? [] : connections > 1 ? [line(1), line(2), line(3)] : [line(1)], nextSince: null,
  }));
  if (url.endsWith('/summary')) return res.end(JSON.stringify(ready
    ? { status: 'completed', summary: 'Overview', highlights: ['One', 'Two', 'Three'] } : { status: 'pending' }));
  if (url.endsWith('/ask')) {
    questions++;
    let body = '';
    for await (const chunk of req) body += chunk;
    return res.end(JSON.stringify({ answer: JSON.parse(body).question === 'Where is the match being played?' ? 'Ground' : 'Unexpected' }));
  }
  res.end(JSON.stringify({ innings: [{ inningsNumber: 1, status: 'COMPLETED', battingTeam: 'teamA' }] }));
}
try {
  await vite.listen();
  for (const width of [360, 1280]) {
    connections = 0;
    attempts = 0;
    questions = 0;
    ready = false;
    const profile = await mkdtemp(join(tmpdir(), 'krikbuzz-ai-'));
    const result = new Promise<string>(resolve => { finish = resolve; });
    const child = spawn(chrome, ['--headless', '--no-first-run', '--disable-background-networking',
      '--user-data-dir=' + profile, '--window-size=' + width + ',900',
      vite.resolvedUrls!.local[0] + 'tests/ai.html'], { stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => finish('timeout'), 30000);
    try {
      assert.equal(await result, 'pass');
      assert.equal(connections, 2);
      assert.equal(questions, 2);
      console.log('AI browser checks passed at width', width);
    } finally {
      clearTimeout(timer);
      const closed = once(child, 'close');
      child.kill();
      await closed;
      await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    }
  }
} finally {
  await io.close();
  await vite.close();
}
