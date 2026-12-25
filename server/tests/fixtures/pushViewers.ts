import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import app from '../../src/app.ts';

interface Viewer {
  token: string;
  endpoint: string;
  subscribed: boolean;
}

// Isolated browser profiles share the test database but never a login.
export async function verifyDemoViewers(chrome: string, viewers: Viewer[]) {
  const host = express();
  const root = '/' + randomUUID();
  const seen = new Set<number>();
  host.get(root + '/:index', (req, res) => {
    const index = Number(req.params.index);
    const viewer = viewers[index];
    if (!viewer) return res.sendStatus(404);
    res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><script>
      (async () => {
        const headers = { Authorization: 'Bearer ' + ${JSON.stringify(viewer.token)}, 'Content-Type': 'application/json' };
        const response = await fetch('/api/push/status', {
          method: 'POST', headers, body: JSON.stringify({ matchId: 'demo', endpoint: ${JSON.stringify(viewer.endpoint)} })
        });
        const status = await response.json();
        const { balls } = await (await fetch('/api/matches/demo/balls', { headers })).json();
        if (status.subscribed === ${viewer.subscribed} && balls.length === 2 && balls[1].seq === 2 && balls[1].wicket)
          await fetch(location.pathname, {method:'POST'});
      })();
    </script>`);
  });
  host.post(root + '/:index', (req, res) => {
    seen.add(Number(req.params.index));
    res.sendStatus(204);
  });
  host.use(app);
  const server = host.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  try {
    const results = await Promise.allSettled(viewers.map(async (_, index) => {
      const profile = await mkdtemp(join(tmpdir(), 'krikbuzz-viewer-'));
      const child = spawn(chrome, ['--headless', '--no-first-run', '--disable-background-networking',
        '--user-data-dir=' + profile, 'http://127.0.0.1:' + address.port + root + '/' + index],
      { stdio: 'ignore', windowsHide: true });
      const closed = once(child, 'close');
      try {
        for (let n = 0; n < 150 && !seen.has(index); n++) await new Promise(resolve => setTimeout(resolve, 100));
        assert(seen.has(index), 'Browser did not confirm Demo and subscription');
      } finally {
        child.kill();
        await closed;
        await rm(profile, { recursive: true, force: true, maxRetries: 5 });
      }
    }));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  } finally { server.close(); }
}
