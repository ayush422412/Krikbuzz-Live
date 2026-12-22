import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import app from '../src/app.ts';
import { attachSocketServer } from '../src/sockets/index.ts';

async function setup(t: TestContext) {
  const server = app.listen(0, '127.0.0.1');
  const io = attachSocketServer(server);
  t.after(async () => {
    if (server.listening) await io.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  return { server, io, host: '127.0.0.1:' + address.port };
}

async function connect(host: string) {
  const client = new WebSocket('ws://' + host + '/ws/?EIO=4&transport=websocket');
  // Engine.IO sends OPEN first. Packet 40 connects the default Socket.IO namespace.
  const [open] = await once(client, 'message');
  assert.match(open.data, /^0\{/);
  const connected = once(client, 'message');
  client.send('40');
  const [reply] = await connected;
  assert.match(reply.data, /^40\{/);
  return { client, id: JSON.parse(reply.data.slice(2)).sid as string };
}

test('Socket.IO shares the HTTP port and handles a client disconnect', { timeout: 5000 }, async t => {
  const { host, io } = await setup(t);
  const { client, id } = await connect(host);
  const socket = io.sockets.sockets.get(id);
  assert(socket?.connected);
  const health = await fetch('http://' + host + '/api/health');
  assert.deepEqual(await health.json(), { status: 'ok' });
  const disconnected = once(socket, 'disconnect');
  client.close();
  await disconnected;
  assert.equal(io.sockets.sockets.size, 0);
});

test('shutdown disconnects active sockets and closes the shared listener', { timeout: 5000 }, async t => {
  const { server, host, io } = await setup(t);
  const { client } = await connect(host);
  const closed = once(client, 'close');
  await io.close();
  await closed;
  assert.equal(server.listening, false);
  assert.equal(io.sockets.sockets.size, 0);
});

test('only /ws handles the handshake and rejects disallowed browser origins', async t => {
  const { host } = await setup(t);
  const base = 'http://' + host;
  const query = '/?EIO=4&transport=polling';
  assert.equal((await fetch(base + '/socket.io' + query)).status, 404);
  const denied = await fetch(base + '/ws' + query, { headers: { Origin: 'https://blocked.invalid' } });
  assert.equal(denied.status, 403);
});
