// Build first, then run with the local server environment and disposable databases.
import './safety.ts';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';

const uri = new URL(process.env.TEST_MONGODB_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017');
assert(['localhost', '127.0.0.1', '[::1]'].includes(uri.hostname), 'Smoke test requires local MongoDB');
const db = 'smoke_test_' + randomUUID().replaceAll('-', '');
uri.pathname = '/' + db;
const password = 'Aa1!' + randomUUID();
const child = fork(new URL('./fixtures/compiledBackend.ts', import.meta.url), [], {
  execArgv: [], env: {
    ...process.env, NODE_ENV: 'production', PORT: '0', MONGODB_URI: uri.href,
    JWT_SECRET: randomUUID(), CORS_ORIGINS: 'http://localhost:5173',
    ADMIN_EMAIL: 'smoke-admin@example.org', ADMIN_PASSWORD: password,
    OPENAI_API_KEY: '', GEMINI_API_KEY: '', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '',
    VAPID_SUBJECT: '', DEMO_ALWAYS_RUNNING: 'false',
  }, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
});
const exit = once(child, 'exit');
const timeout = setTimeout(() => child.kill(), 20000);
try {
  const [port] = await Promise.race([
    once(child, 'message'),
    exit.then(() => { throw new Error('Compiled backend exited before listening'); }),
  ]);
  assert.equal(typeof port, 'number');
  const base = 'http://127.0.0.1:' + port + '/api';
  assert.deepEqual(await (await fetch(base + '/health')).json(), { status: 'ok' });
  const response = await fetch(base + '/auth/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'smoke-admin@example.org', password }) });
  assert.equal(response.status, 200);
  const auth = await response.json();
  assert.equal(auth.user.role, 'admin');
  assert.equal((await fetch(base + '/auth/admin-test', {
    headers: { Authorization: 'Bearer ' + auth.token },
  })).status, 200);
  console.log('Compiled production startup, health and admin authentication passed');
} finally {
  if (child.connected) child.disconnect();
  const [code] = await exit;
  clearTimeout(timeout);
  await mongoose.connect(uri.href, { dbName: db, serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  assert.equal(code, 0, 'Compiled backend did not shut down cleanly');
}
