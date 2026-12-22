import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectTestDatabase } from './database.ts';
import { registerUser } from '../src/services/authService.ts';
import User from '../src/models/User.ts';
import { signToken } from '../src/utils/jwt.ts';
import app from '../src/app.ts';
import { attachSocketServer } from '../src/sockets/index.ts';

const dbName = 'socket_test_' + randomUUID();
const secret = randomUUID();
let fan: Awaited<ReturnType<typeof registerUser>>;

before(async () => {
  process.env.JWT_SECRET = secret;
  process.env.JWT_EXPIRES_IN = '1h';
  await connectTestDatabase(dbName);
  fan = await registerUser({ name: 'Fan', email: 'fan@example.org', password: randomUUID() });
});

after(async () => {
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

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

async function handshake(host: string, auth: object) {
  const client = new WebSocket('ws://' + host + '/ws/?EIO=4&transport=websocket');
  // Engine.IO sends OPEN first. Packet 40 connects the default Socket.IO namespace.
  const [open] = await once(client, 'message');
  assert.match(open.data, /^0\{/);
  const connected = once(client, 'message');
  client.send('40' + JSON.stringify(auth));
  const [reply] = await connected;
  return { client, packet: String(reply.data) };
}

async function connect(host: string, auth: object = { token: fan.token }) {
  const { client, packet } = await handshake(host, auth);
  assert.match(packet, /^40\{/);
  return { client, id: JSON.parse(packet.slice(2)).sid as string };
}

test('only the database supplies the socket identity and current role', { timeout: 5000 }, async t => {
  const { host, io } = await setup(t);
  const { user, token } = await registerUser({
    name: 'Staff', email: 'staff@example.org', password: randomUUID(),
  });
  await User.updateOne({ _id: user.id }, { role: 'admin' });
  const admin = await connect(host, { token: 'Bearer ' + token, id: fan.user.id, role: 'fan' });
  assert.deepEqual(io.sockets.sockets.get(admin.id)?.data.user, { id: user.id, role: 'admin' });
  admin.client.close();

  const stale = signToken(user.id, 'admin');
  await User.updateOne({ _id: user.id }, { role: 'fan' });
  const demoted = await connect(host, { token: stale, role: 'admin', userId: fan.user.id });
  assert.deepEqual(io.sockets.sockets.get(demoted.id)?.data.user, { id: user.id, role: 'fan' });
  demoted.client.close();
});

test('Bearer header authenticates on the Engine.IO polling handshake', async t => {
  const { host, io } = await setup(t);
  const url = 'http://' + host + '/ws/?EIO=4&transport=polling';
  const headers = { Authorization: 'Bearer ' + fan.token };
  const open = await (await fetch(url, { headers })).text();
  const session = url + '&sid=' + JSON.parse(open.slice(1)).sid;
  await fetch(session, { method: 'POST', body: '40' });
  const packet = await (await fetch(session)).text();
  assert.match(packet, /^40\{/);
  const socket = io.sockets.sockets.get(JSON.parse(packet.slice(2)).sid);
  assert.deepEqual(socket?.data.user, { id: fan.user.id, role: 'fan' });
});

test('missing, malformed, forged, expired, incomplete and deleted identities fail uniformly',
  { timeout: 8000 }, async t => {
    const { host, io } = await setup(t);
    const deleted = await registerUser({ name: 'Old', email: 'old@example.org', password: randomUUID() });
    await User.deleteOne({ _id: deleted.user.id });
    const claims = { sub: fan.user.id, role: 'fan' };
    let connections = 0;
    io.on('connection', () => { connections++; });
    for (const auth of [
      {}, { role: 'admin', userId: fan.user.id }, { token: 123 }, { token: 'not-a-jwt' },
      { token: 'Basic ' + fan.token }, { token: 'Bearer ' + fan.token + ',other' },
      { token: ' ' + fan.token },
      { token: jwt.sign(claims, randomUUID(), { expiresIn: 60 }) },
      { token: jwt.sign(claims, secret, { expiresIn: -1 }) },
      { token: jwt.sign(claims, secret) },
      { token: jwt.sign({ sub: fan.user.id }, secret, { expiresIn: 60 }) },
      { token: deleted.token },
    ]) {
      const { client, packet } = await handshake(host, auth);
      client.close();
      assert.equal(packet, '44{"message":"Unauthorized"}');
    }
    assert.equal(connections, 0);
    assert.equal(io.sockets.sockets.size, 0);
  });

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
