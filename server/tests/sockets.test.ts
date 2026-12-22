import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectTestDatabase } from './database.ts';
import { registerUser } from '../src/services/authService.ts';
import User from '../src/models/User.ts';
import Match from '../src/models/Match.ts';
import type { MatchRoomEvents } from '../src/sockets/matchRooms.ts';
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

function fixture() {
  return Match.create({
    title: 'Alpha vs Beta', format: 'T20', venue: 'Ground', startTime: new Date(),
    teamA: { name: 'Alpha', code: 'AL' }, teamB: { name: 'Beta', code: 'BT' },
  });
}

// Socket.IO EVENT with acknowledgement ID 1, followed by the matching ACK.
async function roomRequest(client: WebSocket, event: keyof MatchRoomEvents, payload: unknown) {
  const reply = once(client, 'message');
  client.send('421' + JSON.stringify([event, payload]));
  const [message] = await reply;
  assert.match(message.data, /^431\[/);
  return JSON.parse(message.data.slice(3))[0];
}

test('verified aliases join one room, duplicate requests and rapid leave preserve order',
  { timeout: 8000 }, async t => {
    const { host, io } = await setup(t);
    const match = await fixture();
    const { client, id } = await connect(host);
    const rooms = io.sockets.adapter.rooms;
    const key = 'match:' + match.id;
    for (const matchId of [match.publicId, match.id]) {
      assert.deepEqual(await roomRequest(client, 'match:join', { matchId }),
        { ok: true, matchId: match.id, joined: true });
    }
    assert.deepEqual(io.sockets.sockets.get(id)?.rooms, new Set([id, key]));
    for (const matchId of [match.id, match.publicId]) {
      assert.deepEqual(await roomRequest(client, 'match:leave', { matchId }),
        { ok: true, matchId: match.id, joined: false });
    }
    assert(!rooms.has(key));
    client.send('42' + JSON.stringify(['match:join', { matchId: match.publicId }]));
    await roomRequest(client, 'match:leave', { matchId: match.id });
    assert(!rooms.has(key));
    client.close();
  });

test('missing matches, invalid IDs and client room or identity overrides are rejected',
  { timeout: 8000 }, async t => {
    const { host, io } = await setup(t);
    const { client, id } = await connect(host);
    const matchId = (await fixture()).publicId;
    for (const payload of [null, {}, { matchId: 1 }, { matchId: 'match:demo' },
      { matchId, room: id }, { matchId, role: 'admin' }, { matchId, userId: id }]) {
      assert.deepEqual(await roomRequest(client, 'match:join', payload),
        { ok: false, error: 'INVALID_REQUEST' });
    }
    for (const missing of ['unknown', new mongoose.Types.ObjectId().toString()]) {
      assert.deepEqual(await roomRequest(client, 'match:join', { matchId: missing }),
        { ok: false, error: 'MATCH_NOT_FOUND' });
    }
    assert.deepEqual(io.sockets.sockets.get(id)?.rooms, new Set([id]));
    client.close();
  });

test('two users can share a match, leave independently and clean up on disconnect',
  { timeout: 10000 }, async t => {
    const { host, io } = await setup(t);
    const other = await registerUser({ name: 'Other', email: 'other@example.org', password: randomUUID() });
    const a = await connect(host);
    const b = await connect(host, { token: other.token });
    const first = await fixture();
    const second = await fixture();
    const rooms = io.sockets.adapter.rooms;
    await roomRequest(a.client, 'match:join', { matchId: first.id });
    await roomRequest(b.client, 'match:join', { matchId: first.publicId });
    assert.deepEqual(rooms.get('match:' + first.id), new Set([a.id, b.id]));
    await roomRequest(b.client, 'match:join', { matchId: second.id });
    await roomRequest(b.client, 'match:leave', { matchId: first.id });
    assert.deepEqual(rooms.get('match:' + first.id), new Set([a.id]));
    assert.deepEqual(rooms.get('match:' + second.id), new Set([b.id]));
    const disconnected = once(io.sockets.sockets.get(b.id)!, 'disconnect');
    b.client.close();
    await disconnected;
    assert(!rooms.has('match:' + second.id));
    assert.deepEqual(rooms.get('match:' + first.id), new Set([a.id]));
    a.client.close();
  });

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
