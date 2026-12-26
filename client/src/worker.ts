/// <reference lib="webworker" />
export {};

declare const shell: { version: string; paths: string[] };
const sw = self as unknown as ServiceWorkerGlobalScope;
const prefix = 'krikbuzz-shell-';
const cacheName = prefix + shell.version;

function validMatch(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value);
}

sw.addEventListener('push', event => {
  try {
    const { title, body, data } = event.data?.json();
    if (title !== 'Wicket!' || typeof body !== 'string' || !body.trim() || !validMatch(data?.matchId)
      || !Number.isSafeInteger(data.seq) || data.seq < 1) return;
    const { matchId, seq } = data;
    event.waitUntil(sw.registration.showNotification(title, {
      body, icon: '/icon-192.png', tag: 'wicket:' + matchId + ':' + seq, data: { matchId, seq },
    }));
  } catch { /* Ignore malformed payloads. */ }
});

sw.addEventListener('notificationclick', event => {
  event.notification.close();
  const id = event.notification.data?.matchId;
  if (!validMatch(id)) return;
  event.waitUntil((async () => {
    const url = new URL('/matches/' + id, sw.location.origin);
    const tabs = await sw.clients.matchAll({ type: 'window' });
    const match = tabs.find(tab => new URL(tab.url).pathname === url.pathname);
    if (match) return match.focus();
    const home = tabs.find(tab => ['/', '/matches'].includes(new URL(tab.url).pathname));
    if (home) {
      const opened = await home.navigate(url.href);
      if (opened) return opened.focus();
    }
    return sw.clients.openWindow(url.href);
  })());
});

sw.addEventListener('install', event => {
  if (!shell.paths.length) return;
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(shell.paths.map(path => new Request(path, { credentials: 'omit', cache: 'reload' })))));
});

sw.addEventListener('activate', event => {
  if (!shell.paths.length) return event.waitUntil(sw.clients.claim());
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await sw.clients.claim();
  })());
});

sw.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(sw.skipWaiting());
});

sw.addEventListener('fetch', event => {
  if (!shell.paths.length) return;
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;
  if (request.mode === 'navigate') {
    if (!/^\/(?:index\.html|login|signup|admin|leaderboard|matches(?:\/[^/]+)?)?\/?$/.test(url.pathname)) return;
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      if (/^\/(?:matches(?:\/[^/]+)?)?\/?$/.test(url.pathname)) {
        const index = await cache.match('/index.html');
        if (index) return new Response((await index.text()).replace('<html ', '<html data-offline '),
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      return await cache.match('/offline.html') ?? Response.error();
    }));
  } else if (!url.search && shell.paths.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      await cache.match(url.pathname) ?? fetch(request)));
  }
});
