import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { savedCards } from '../src/services/scorecards.ts';

test('unavailable IndexedDB reports a read failure', async () => {
  await assert.rejects(savedCards(), /indexedDB/);
});

test('offline mutations never reach the network and are not replayed', async t => {
  const vite = await createServer({
    cacheDir: 'node_modules/.vite-test-offline',
    configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://localhost/api') },
  });
  t.after(() => vite.close());
  const { session } = await vite.ssrLoadModule('/src/features/auth/session.ts');
  t.mock.method(session, 'read', () => null);
  const { store } = await vite.ssrLoadModule('/src/app/store.ts');
  const { baseApi } = await vite.ssrLoadModule('/src/services/baseApi.ts');
  await vite.ssrLoadModule('/src/services/chatApi.ts');
  await vite.ssrLoadModule('/src/services/predictionApi.ts');
  await vite.ssrLoadModule('/src/services/aiApi.ts');
  const network = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  t.after(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    store.dispatch(baseApi.util.resetApiState());
  });
  for (const name of ['sendChat', 'predict', 'ask']) {
    const result = await store.dispatch(baseApi.endpoints[name].initiate({
      id: 'demo', text: 'Message', innings: 1, over: 2, bucket: '0-5', question: 'Score?',
    }));
    assert.equal(result.error.status, 'CUSTOM_ERROR');
  }
  Object.defineProperty(navigator, 'onLine', { value: true });
  store.dispatch(baseApi.internalActions.onOnline());
  assert.equal(network.mock.callCount(), 0);
});
