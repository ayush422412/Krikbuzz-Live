// Build first. Set CHROME_PATH to a local Chrome executable.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const chrome = process.env.CHROME_PATH;
assert(chrome);
const manifest = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8'));
assert.equal(manifest.name, 'Krikbuzz Live');
assert.equal(manifest.short_name, 'Krikbuzz');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.start_url, '/');
assert.equal(manifest.theme_color, '#073c36');
for (const icon of manifest.icons) {
  const png = await readFile('dist' + icon.src);
  assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
}

async function exercise() {
  const wait = async (check: () => boolean, label: string) => {
    for (let i = 0; i < 150; i++) {
      if (check()) return;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    throw new Error(label);
  };
  const button = () => Array.from(document.querySelectorAll('button')).find(item => item.textContent === 'Install Krikbuzz');
  await wait(() => !!navigator.serviceWorker.controller && !!document.querySelector('form'), 'registration or routing');
  const names = await caches.keys();
  if (names.length !== 1 || !names[0].startsWith('krikbuzz-shell-')) throw new Error('cache name');
  const cache = await caches.open(names[0]);
  const paths = async () => (await cache.keys()).map(req => new URL(req.url).pathname);
  const initial = await paths();
  for (const suffix of ['/index.html', '/offline.html', '.js', '.css', '.webmanifest', '.png']) {
    if (!initial.some(path => path.endsWith(suffix))) throw new Error('missing ' + suffix);
  }
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const response = await fetch('/api/private', { method, headers: { Authorization: 'Bearer test-only' } });
    if (await response.text() !== method) throw new Error('network bypass');
  }
  await fetch('/api/public');
  if ((await paths()).length !== initial.length || (await paths()).some(path => path.startsWith('/api'))) {
    throw new Error('API cached');
  }
  let prompts = 0;
  const offer = () => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: async () => { prompts++; }, userChoice: Promise.resolve({ outcome: 'dismissed' }),
  }));
  offer();
  await new Promise(resolve => setTimeout(resolve, 100));
  await wait(() => !!button(), 'install hidden');
  button()?.click();
  await wait(() => !button(), 'dismissal');
  offer();
  await new Promise(resolve => setTimeout(resolve, 100));
  if (button() || prompts !== 1 || document.body.innerText.includes('Live installed.')) throw new Error('repeated offer');
  const frame = document.createElement('iframe');
  frame.src = '/admin';
  document.body.append(frame);
  await wait(() => !!frame.contentDocument?.body?.innerText.includes('Krikbuzz Live is offline'), 'fallback');
  frame.src = '/matches/offline-test';
  await wait(() => !!frame.contentDocument?.body?.innerText.includes('No saved scorecard'), 'uncached match');
  const teamA = { name: 'Alpha', code: 'AL' };
  const teamB = { name: 'Beta', code: 'BT' };
  const board = {
    match: { _id: 'internal', publicId: 'demo', currentInnings: 1, teamA, teamB, title: 'Shared match',
      format: 'T20', venue: 'Ground', status: 'LIVE', startTime: new Date().toISOString(), token: 'never-save' },
    innings: { _id: 'one', inningsNumber: 1, status: 'IN_PROGRESS', battingTeam: teamA, bowlingTeam: teamB,
      totalRuns: 12, totalWickets: 1, legalBalls: 6, overs: '1.0', ballsRemaining: 114, currentRunRate: 12,
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penaltyRuns: 0 } },
    recentDeliveries: [], chat: 'never-save',
  };
  const refresh = async (score: number) => {
    const view = frame.contentWindow!;
    view.fetch = async () => Response.json({ ...board, innings: { ...board.innings, totalRuns: score } });
    if (score === 12) view.dispatchEvent(new Event('online'));
    else frame.contentDocument!.querySelector('button')!.click();
    await wait(() => frame.contentWindow?.location.pathname === '/login', 'public refresh');
    frame.src = '/matches/internal';
    await wait(() => !!frame.contentDocument?.body?.innerText.includes(score + '/1'), 'cached score ' + score);
    if (!frame.contentDocument!.querySelector('time') || frame.contentDocument!.querySelector('form')) throw new Error('read-only');
  };
  frame.src = '/matches/demo';
  await wait(() => frame.contentWindow?.location.pathname === '/matches/demo' &&
    !!frame.contentDocument?.body?.innerText.includes('No saved scorecard'), 'Demo empty');
  await refresh(12);
  await refresh(18);
  const db = await new Promise<IDBDatabase>(resolve => {
    const open = indexedDB.open('krikbuzz-public');
    open.onsuccess = () => resolve(open.result);
  });
  const rows = await new Promise<{ id: string }[]>(resolve => {
    const read = db.transaction('cards').objectStore('cards').getAll();
    read.onsuccess = () => resolve(read.result);
  });
  if (rows.length !== 1 || rows[0].id !== 'demo' || JSON.stringify(rows).includes('never-save')) throw new Error('public fields');
  db.transaction('cards', 'readwrite').objectStore('cards').put({ id: 'other', board: null, savedAt: Date.now() });
  db.close();
  frame.src = '/matches/other';
  await wait(() => !!frame.contentDocument?.body?.innerText.includes('No saved scorecard'), 'corrupt cache');
  frame.remove();
  await fetch('/change-worker', { method: 'POST' });
  await (await navigator.serviceWorker.ready).update();
  await wait(() => document.body.innerText.includes('Update · Reload'), 'waiting update');
}

let finish!: (message: string) => void;
const result = new Promise<string>(resolve => { finish = resolve; });
let changed = false;
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript',
  '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url!, 'http://localhost').pathname;
  if (path.startsWith('/matches/') || path === '/admin') return req.socket.destroy();
  if (path.startsWith('/api/')) return res.end(req.method);
  if (path === '/change-worker') { changed = true; return res.end(); }
  if (path.startsWith('/result/')) { finish(decodeURIComponent(path.slice(8))); return res.end(); }
  const file = path === '/login' ? '/index.html' : path;
  try {
    const bytes = await readFile('dist' + file);
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    if (path === '/login') return res.end(bytes.toString().replace('</body>',
    '<script>(' + exercise.toString() + ')().then(()=>fetch("/result/pass"),e=>fetch("/result/"+encodeURIComponent(e.stack||e.message)))</script></body>'));
    if (path === '/sw.js' && changed) return res.end(bytes.toString().replace(/"version":"\w+"/, '"version":"next"'));
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
assert(address && typeof address !== 'string');
const profile = await mkdtemp(join(tmpdir(), 'krikbuzz-pwa-'));
const child = spawn(chrome, ['--headless', '--no-first-run', '--disable-background-networking',
  '--user-data-dir=' + profile, 'http://127.0.0.1:' + address.port + '/login'], { stdio: 'ignore', windowsHide: true });
const timer = setTimeout(() => finish('timeout'), 35000);
try {
  assert.equal(await result, 'pass');
  console.log('Manifest, worker, login, shell, API bypass, dismissal, fallback, offline Demo, refresh, isolation and update passed');
} finally {
  clearTimeout(timer);
  server.close();
  server.closeAllConnections();
  const closed = once(child, 'close');
  child.kill();
  await closed;
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
