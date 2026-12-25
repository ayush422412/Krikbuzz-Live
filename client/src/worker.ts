/// <reference lib="webworker" />
export {};

declare const shell: { version: string; paths: string[] };
const sw = self as unknown as ServiceWorkerGlobalScope;
const prefix = 'krikbuzz-shell-';
const cacheName = prefix + shell.version;

sw.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(shell.paths.map(path => new Request(path, { credentials: 'omit', cache: 'reload' })))));
});

sw.addEventListener('activate', event => {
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
