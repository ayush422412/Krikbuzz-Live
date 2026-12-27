import { startSimulator } from '../src/simulator/lifecycle.ts';
import { controlSimulation } from '../src/simulator/coordination.ts';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fork } from 'node:child_process';
import { createRedisClient } from '../src/config/redis.ts';
import { after, before, test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectTestDatabase } from './database.ts';
import { registerUser } from '../src/services/authService.ts';
import User from '../src/models/User.ts';
import Match from '../src/models/Match.ts';
import Innings from '../src/models/Innings.ts';
import Delivery from '../src/models/Delivery.ts';
import Chat from '../src/models/Chat.ts';
import { moderationFixture } from './fixtures/moderation.ts';
import type { ChatMessage } from '../src/services/chatService.ts';
import Prediction from '../src/models/Prediction.ts';
import { scorePendingOvers } from '../src/services/predictionScoring.ts';
import { persistDelivery } from '../src/services/deliveryService.ts';
import { BallBus, deliveryEvents, type CommittedBall } from '../src/services/deliveryTransaction.ts';
import { startBallDistribution } from '../src/services/ballDistribution.ts';
import { setTimeout as delay } from 'node:timers/promises';
import { scheduleMatch, claimDueMatch, simulatorState } from '../src/simulator/coordination.ts';
import { runTick } from '../src/simulator/tick.ts';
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
  await Promise.all([Match.init(), Innings.init(), Delivery.init()]);
  fan = await registerUser({ name: 'Fan', email: 'fan@example.org', password: randomUUID() });
});

after(async () => {
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function setup(t: TestContext, bus = deliveryEvents, key?: string) {
  const server = createServer(app);
  const io = attachSocketServer(server, bus);
  const adapter = key ? await startBallDistribution(io, key, bus) : undefined;
  t.after(async () => {
    if (server.listening) await io.close();
    await adapter?.stop();
    if (adapter) {
      assert.equal(adapter.publisher.isOpen, false);
      assert.equal(adapter.subscriber.isOpen, false);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  return { server, io, adapter, host: '127.0.0.1:' + address.port };
}

async function handshake(host: string, auth: object, query = '', listen?: (client: WebSocket) => void) {
  const client = new WebSocket('ws://' + host + '/ws-io/?EIO=4&transport=websocket' + query);
  // Engine.IO sends OPEN first. Packet 40 connects the default Socket.IO namespace.
  const [open] = await once(client, 'message');
  assert.match(open.data, /^0\{/);
  const connected = once(client, 'message');
  listen?.(client);
  client.send('40' + JSON.stringify(auth));
  const [reply] = await connected;
  return { client, packet: String(reply.data) };
}

async function resumeFeed(host: string, matchId: string, since: number) {
  const balls: CommittedBall[] = [];
  let completion!: Promise<{ matchId: string; seq: number }>;
  const query = '&matchId=' + matchId + '&since=' + since;
  const { client, packet } = await handshake(host, { token: fan.token }, query, client => {
    completion = new Promise((resolve, reject) => {
      client.addEventListener('close', () => reject(new Error('Replay interrupted')));
      client.addEventListener('message', e => {
        if (!String(e.data).startsWith('42[')) return;
        const [event, data] = JSON.parse(String(e.data).slice(2));
        if (event === 'ball') balls.push(data);
        if (event === 'replay:complete') resolve(data);
      });
    });
  });
  assert.match(packet, /^40\{/);
  const completed = await completion;
  return { client, balls, completed };
}

async function replay(host: string, matchId: string, since: number) {
  const { client, balls, completed } = await resumeFeed(host, matchId, since);
  client.close();
  return { balls, completed };
}

async function connect(host: string, auth: object = { token: fan.token }) {
  const { client, packet } = await handshake(host, auth);
  assert.match(packet, /^40\{/);
  return { client, id: JSON.parse(packet.slice(2)).sid as string };
}

function fixture(publicId?: string) {
  return Match.create({
    publicId,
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

async function watchMatch(host: string, matchId: string, token = fan.token) {
  const { client } = await connect(host, { token });
  const balls: CommittedBall[] = [];
  const messages: ChatMessage[] = [];
  client.addEventListener('message', message => {
    const packet = String(message.data);
    if (!packet.startsWith('42[')) return;
    const [name, payload] = JSON.parse(packet.slice(2));
    if (name === 'ball') balls.push(payload);
    if (name === 'chat:message') messages.push(payload);
  });
  assert.equal((await roomRequest(client, 'match:join', { matchId })).ok, true);
  // An ordered ACK after the writes drains earlier packets without timing sleeps.
  async function flush() {
    const ack = new Promise<void>(resolve => {
      function receive(message: MessageEvent) {
        if (!String(message.data).startsWith('432[')) return;
        client.removeEventListener('message', receive);
        resolve();
      }
      client.addEventListener('message', receive);
    });
    client.send('422' + JSON.stringify(['match:join', { matchId }]));
    await ack;
  }
  return { balls, messages, flush, client };
}

async function postChat(host: string, matchId: string, text: string, token = fan.token) {
  const response = await fetch('http://' + host + '/api/matches/' + matchId + '/chat', {
    method: 'POST', body: JSON.stringify({ text }),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  });
  assert.equal(response.status, 201);
  const { message } = await response.json();
  assert.equal(message.text, text);
  assert.equal((await Chat.findById(message.id).orFail()).text, text);
  return message as ChatMessage;
}

test('demo chat only delivers saved HTTP messages and recovers overlapping history after reconnect',
  { timeout: 15000 }, async t => {
    const { host } = await setup(t);
    await moderationFixture(t);
    const demo = await fixture('demo');
    t.after(async () => {
      await Chat.deleteMany({ matchId: demo._id });
      await demo.deleteOne();
    });
    const peer = await registerUser({ name: 'Peer', email: randomUUID() + '@example.org', password: randomUUID() });
    const a = await watchMatch(host, 'demo');
    const b = await watchMatch(host, demo.id, peer.token);
    const other = await watchMatch(host, (await fixture()).id);
    a.client.send('42' + JSON.stringify(['chat:message', { text: 'Spoof', matchId: demo.id }]));
    await a.flush();
    assert.equal(await Chat.countDocuments({ matchId: demo._id }), 0);
    const first = await postChat(host, 'demo', 'Great shot!');
    await Promise.all([a.flush(), b.flush()]);
    assert.deepEqual(a.messages, [first]);
    assert.deepEqual(b.messages, [first]);
    const closed = once(b.client, 'close');
    b.client.close();
    await closed;
    const missed = await postChat(host, demo.id, 'Into the stands!');
    const back = await watchMatch(host, 'demo', peer.token);
    const reply = await postChat(host, 'demo', 'What a finish!', peer.token);
    assert.deepEqual(reply.sender, { name: 'Peer' });
    await Promise.all([a.flush(), back.flush(), other.flush()]);
    assert.deepEqual(back.messages, [reply]);
    assert.deepEqual(a.messages, [first, missed, reply]);
    assert.deepEqual(other.messages, []);

    // Join before fetching. The last live event also appears in the first history page.
    const received = new Map(b.messages.map(item => [item.id, item]));
    const url = 'http://' + host + '/api/matches/demo/chat?limit=1';
    let cursor: string | null = null;
    do {
      const response: Response = await fetch(url + (cursor ? '&before=' + cursor : ''));
      assert.equal(response.status, 200);
      const page: { messages: ChatMessage[]; nextCursor: string | null } = await response.json();
      if (page.messages.some(item => received.has(item.id))) break;
      for (const item of page.messages) received.set(item.id, item);
      cursor = page.nextCursor;
    } while (cursor);
    for (const item of back.messages) received.set(item.id, item);
    assert.equal(received.size, 3);
    assert.deepEqual(received.get(missed.id), missed);
    assert.deepEqual(received.get(reply.id), reply);
    for (const viewer of [a, back, other]) viewer.client.close();
  });

test('a failed chat insert produces no live event or saved message', { timeout: 10000 }, async t => {
  await moderationFixture(t);
  const { host } = await setup(t);
  const match = await fixture();
  const viewer = await watchMatch(host, match.id);
  const insert = t.mock.method(Chat, 'create', async () => { throw new Error('Insert unavailable'); });
  const response = await fetch('http://' + host + '/api/matches/' + match.id + '/chat', {
    method: 'POST', body: JSON.stringify({ text: 'Close call' }),
    headers: { Authorization: 'Bearer ' + fan.token, 'Content-Type': 'application/json' },
  });
  assert.equal(insert.mock.callCount(), 1);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'Internal server error' });
  await viewer.flush();
  assert.deepEqual(viewer.messages, []);
  assert.equal(await Chat.countDocuments({ matchId: match._id }), 0);
  viewer.client.close();
});

test('Redis adapter sends chat once across servers and respects room departures',
  { skip: !process.env.REDIS_URL, timeout: 18000 }, async t => {
    await moderationFixture(t);
    const key = 'krikbuzz:chat:test:' + randomUUID();
    const a = await setup(t, deliveryEvents, key);
    const b = await setup(t, new BallBus(), key);
    const match = await fixture();
    const local = await watchMatch(a.host, match.id);
    const remote = await watchMatch(b.host, match.publicId);
    const outside = await watchMatch(b.host, (await fixture()).id);
    const first = await postChat(a.host, match.id, 'Well played!');
    await until(() => remote.messages.length > 0);
    assert.deepEqual(remote.messages, [first]);
    assert.equal((await roomRequest(remote.client, 'match:leave', { matchId: match.id })).ok, true);
    const second = await postChat(b.host, match.publicId, 'Great catch!');
    await until(() => local.messages.length === 2);
    assert.deepEqual(local.messages, [first, second]);
    assert.deepEqual(remote.messages, [first]);
    assert.deepEqual(outside.messages, []);
    for (const viewer of [local, remote, outside]) viewer.client.close();
  });

test('two signed-in fans share moderated chat across servers with one quota per user',
  { skip: !process.env.REDIS_URL, timeout: 20000 }, async t => {
    const provider = await moderationFixture(t);
    const channel = 'krikbuzz:chat:test:' + randomUUID();
    const a = await setup(t, deliveryEvents, channel);
    const b = await setup(t, new BallBus(), channel);
    const match = await fixture();
    const other = await fixture();
    const credentials = { email: randomUUID() + '@example.org', password: 'Aa1!' + randomUUID() };
    const signup = await fetch('http://' + a.host + '/api/auth/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials, name: 'Reader' }),
    });
    assert.equal(signup.status, 201);
    const login = await fetch('http://' + b.host + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials),
    });
    assert.equal(login.status, 200);
    const { token, user } = await login.json();
    const peer = await registerUser({ name: 'Responder', email: randomUUID() + '@example.org', password: randomUUID() });
    const sender = await watchMatch(a.host, match.publicId, token);
    const recipient = await watchMatch(b.host, match.id, peer.token);
    const outside = await watchMatch(b.host, other.id, token);
    t.after(() => { for (const viewer of [sender, recipient, outside]) viewer.client.close(); });

    const attempt = (id: string, body: object) => fetch('http://' + b.host + '/api/matches/' + id + '/chat', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal((await attempt(match.id, { text: 'Spoof', userId: peer.user.id })).status, 400);
    assert.equal(provider.bodies.length, 0);
    provider.mode = 'block';
    assert.equal((await attempt(match.id, { text: 'I will hurt you' })).status, 422);
    provider.mode = 'error';
    assert.equal((await attempt(match.id, { text: 'Unavailable' })).status, 503);
    assert.equal(await Chat.countDocuments({ matchId: match.id }), 0);

    provider.mode = 'allow';
    const first = await postChat(a.host, match.publicId, 'Was that a four?', token);
    await until(() => recipient.messages.length > 0);
    assert.deepEqual(recipient.messages, [first]);
    const reply = await postChat(b.host, match.id, 'Yes, just past cover.', peer.token);
    assert.deepEqual(first.sender, { name: user.name });
    assert.deepEqual(reply.sender, { name: peer.user.name });
    await until(() => sender.messages.length > 1);
    assert.deepEqual(sender.messages, [first, reply]);
    const batch = await Promise.all([a, b, a, b].map(({ host }, i) =>
      postChat(host, match.id, 'Shot number ' + i, token)));
    const limited = await attempt(other.id, { text: 'Over limit' });
    assert.equal(limited.status, 429);
    assert.match(limited.headers.get('retry-after') ?? '', /^(?:[1-9]|10)$/);
    assert.equal(provider.bodies.length, 8);
    assert.equal(await Chat.countDocuments({ matchId: match.id, userId: user.id }), 5);
    assert.equal(await Chat.countDocuments({ matchId: other.id }), 0);
    await until(() => sender.messages.length >= 6 && recipient.messages.length >= 6);
    const ordered = (items: ChatMessage[]) => [...items].sort((x, y) =>
      x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id));
    const expected = ordered([first, reply, ...batch]);
    const history = await fetch('http://' + b.host + '/api/matches/' + match.publicId + '/chat');
    assert.deepEqual(await history.json(), { messages: expected, nextCursor: null });
    assert.deepEqual(ordered(sender.messages), expected);
    assert.deepEqual(ordered(recipient.messages), expected);
    assert.deepEqual(outside.messages, []);

    // The other fan can still send, and only the new room gets the message.
    assert.equal((await roomRequest(recipient.client, 'match:leave', { matchId: match.id })).ok, true);
    assert.equal((await roomRequest(recipient.client, 'match:join', { matchId: other.id })).ok, true);
    const next = await postChat(a.host, other.id, 'New match', peer.token);
    await until(() => outside.messages.length > 0 && recipient.messages.length > 6);
    assert.deepEqual(outside.messages, [next]);
    assert.deepEqual(recipient.messages.slice(6), [next]);
    assert.deepEqual(ordered(sender.messages), expected);
  });

test('moderation blocks threats and fails closed before storage or socket broadcast', async t => {
  const provider = await moderationFixture(t);
  const { host } = await setup(t);
  const match = await fixture();
  const viewer = await watchMatch(host, match.id);
  const text = 'I will hurt you and your family';
  const send = () => fetch('http://' + host + '/api/matches/' + match.id + '/chat', {
    method: 'POST', body: JSON.stringify({ text }),
    headers: { Authorization: 'Bearer ' + fan.token, 'Content-Type': 'application/json' },
  });
  for (const mode of ['block', 'error', 'malformed', 'timeout'] as const) {
    provider.mode = mode;
    const response = await send();
    assert.equal(response.status, mode === 'block' ? 422 : 503);
    assert.doesNotMatch(await response.text(), /harassment|private provider|family|test-only/);
  }
  assert.deepEqual(provider.bodies, Array(4).fill({ model: 'omni-moderation-latest', input: text }));
  delete process.env.OPENAI_API_KEY;
  assert.equal((await send()).status, 503);
  assert.equal(provider.bodies.length, 4);
  await viewer.flush();
  assert.deepEqual(viewer.messages, []);
  assert.equal(await Chat.countDocuments({ matchId: match.id }), 0);
  viewer.client.close();
});

async function game(publicId?: string) {
  const match = await fixture(publicId);
  const innings = await Innings.create({
    matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB',
  });
  const input = { matchId: match.id, inningsId: innings.id,
    striker: 'A', nonStriker: 'B', bowler: 'C', batRuns: 2 };
  return { match, input };
}

test('shared demo viewers see the same over, independent picks and one settled leaderboard',
  { timeout: 30000 }, async t => {
    const { host } = await setup(t);
    const { match, input } = await game('demo');
    match.status = 'LIVE';
    await match.save();
    const other = await fixture();
    const accounts = await Promise.all(['Exact', 'Adjacent', 'Late'].map(name =>
      registerUser({ name, email: randomUUID() + '@example.org', password: randomUUID() })));
    const [exact, adjacent, late] = accounts;
    const viewers = await Promise.all([watchMatch(host, 'demo', exact.token), watchMatch(host, match.id, adjacent.token)]);
    t.after(() => viewers.forEach(viewer => viewer.client.close()));

    const base = 'http://' + host + '/api/matches/';
    async function read(path: string, token = fan.token) {
      const response = await fetch(base + path, { headers: { Authorization: 'Bearer ' + token } });
      assert.equal(response.status, 200);
      return response.json();
    }
    async function predict(token: string, bucket: string, id = 'demo') {
      const response = await fetch(base + id + '/predictions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ innings: 1, over: 1, bucket }),
      });
      return response.status;
    }
    const me = 'demo/predictions/me?innings=1&over=1';
    assert.deepEqual(await Promise.all([
      predict(exact.token, '11+'), predict(adjacent.token, '6-10', match.id), predict(fan.token, '0-5'),
    ]), [201, 201, 201]);
    assert.equal(await predict(exact.token, '0-5', match.id), 409);
    assert.equal((await read(me, exact.token)).prediction.bucket, '11+');
    assert.equal((await read(me, adjacent.token)).prediction.bucket, '6-10');
    assert.deepEqual(await read(me, late.token), { prediction: null });

    await persistDelivery({ ...input, batRuns: 0, extras: { wides: 1 } }, randomUUID());
    assert.equal(await predict(late.token, '11+'), 409);
    for (let n = 0; n < 5; n++) await persistDelivery(input, randomUUID());
    await scorePendingOvers();
    assert.deepEqual((await read('demo/leaderboard')).leaderboard, []);
    await persistDelivery(input, randomUUID());
    await Promise.all(viewers.map(viewer => viewer.flush()));
    const [first, second] = viewers;
    assert.deepEqual(first.balls, second.balls);
    assert.deepEqual(first.balls.map(ball => ball.seq), [1, 2, 3, 4, 5, 6, 7]);
    const board = await read('demo/scoreboard', exact.token);
    assert.deepEqual(board, await read(match.id + '/scoreboard', adjacent.token));
    assert.equal(board.innings.totalRuns, 13);
    assert.equal(board.innings.legalBalls, 6);
    assert.equal(first.balls.at(-1)?.innings.totalRuns, board.innings.totalRuns);
    assert.equal(await Match.countDocuments({ publicId: 'demo' }), 1);
    assert.equal(await simulatorState(match._id), 'stopped');

    await scorePendingOvers();
    const result = await read('demo/leaderboard', exact.token);
    assert.deepEqual(result.leaderboard, [exact, adjacent, fan].map(({ user }, index) => ({
      rank: index + 1, userId: user.id, name: user.name, points: [10, 3, 0][index],
      exactPredictions: index === 0 ? 1 : 0, predictionsScored: 1,
    })));
    await scorePendingOvers();
    assert.deepEqual(await read(match.id + '/leaderboard', adjacent.token), result);
    assert.equal(await Prediction.countDocuments({ matchId: match._id, status: 'scored' }), 3);
    assert.deepEqual((await read(other.id + '/leaderboard')).leaderboard, []);
  });

test('live commits exceeding the replay buffer flush once in order before completion',
  { timeout: 30000 }, async t => {
    const { host } = await setup(t);
    const { match, input } = await game();
    await persistDelivery(input, 'before');
    // Pause the first history page after the watermark has been captured.
    const find = Delivery.find.bind(Delivery);
    let resume!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    let started!: () => void;
    const reading = new Promise<void>(resolve => { started = resolve; });
    t.mock.method(Delivery, 'find', (filter: mongoose.QueryFilter<typeof Delivery>) =>
      find(filter).pre(async () => { started(); await gate; }), { times: 1 });
    const result = replay(host, match.id, 0);
    await reading;
    try {
      const incoming = once(deliveryEvents, 'committed');
      await persistDelivery(input, 'during');
      await persistDelivery(input, 'also-during');
      deliveryEvents.emit('received', (await incoming)[0]);
      const wide = { ...input, batRuns: 0, extras: { wides: 1 } };
      for (let i = 0; i < 130; i++) await persistDelivery(wide, 'wide-' + i);
    } finally {
      resume();
    }
    const { balls, completed } = await result;
    assert.deepEqual(balls.map(ball => ball.seq), Array.from({ length: 133 }, (_, i) => i + 1));
    assert.equal(completed.seq, 133);
  });

async function until(check: () => boolean, timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > deadline) assert.fail('Timed out waiting for distributed delivery');
    await delay(20);
  }
}

async function backendProcess(t: TestContext) {
  const { host, port } = mongoose.connection;
  assert(host === 'localhost' || host === '127.0.0.1');
  const child = fork(new URL('./fixtures/backend.ts', import.meta.url), [], {
    execArgv: [], env: {
        ...process.env, PORT: '0', LOG_LEVEL: 'warn', NODE_ENV: 'test', OPENAI_API_KEY: '',
      MONGODB_URI: 'mongodb://' + host + ':' + port + '/' + dbName + '?directConnection=true',
    },
  });
  const exited = once(child, 'exit');
  async function stop() {
    if (child.connected) child.disconnect();
    const force = setTimeout(() => child.kill(), 12000);
    try {
      assert.equal((await exited)[0], 0);
    } finally {
      clearTimeout(force);
    }
  }
  t.after(stop);
  const [boundPort] = await Promise.race([once(child, 'message'), exited]);
  assert(child.exitCode === null && Number.isInteger(boundPort) && boundPort > 0, 'Backend failed to listen');
  return { host: '127.0.0.1:' + boundPort, stop };
}

test('separate backend processes simulate, replay and resume across a graceful restart',
  { skip: !process.env.REDIS_URL || !!process.env.TEST_MONGODB_URI, timeout: 60000 }, async t => {
    const redis = createRedisClient('test-' + randomUUID());
    t.after(() => { if (redis.isOpen) redis.destroy(); });
    await redis.connect();
    const channel = 'krikbuzz:socket:v1:' + dbName + '-request#/#';
    const subscribers = async () => (await redis.pubSubNumSub(channel))[channel];
    const [a, b] = await Promise.all([backendProcess(t), backendProcess(t)]);
    assert.equal(await subscribers(), 2);
    const match = await fixture();
    const viewer = await watchMatch(a.host, match.publicId);
    const peer = await watchMatch(b.host, match.id);
    const outside = await watchMatch(b.host, (await fixture()).id);
    const admin = await registerUser({ name: 'Staff', email: 'process@example.org', password: randomUUID() });
    await User.updateOne({ _id: admin.user.id }, { role: 'admin' });
    const base = 'http://' + b.host + '/api/matches/' + match.publicId;
    const response = await fetch(base + '/simulate', {
      method: 'POST', headers: { Authorization: 'Bearer ' + admin.token },
    });
    assert.equal(response.status, 202);
    await until(() => viewer.balls.length >= 1 && peer.balls.length >= 1);
    assert.deepEqual(viewer.balls[0], peer.balls[0]);
    assert.equal(viewer.balls[0].type, 'ball');
    assert.equal(viewer.balls[0].seq, 1);
    viewer.client.close();
    await a.stop();
    assert.equal(await subscribers(), 1);
    await until(() => peer.balls.length >= 3, 10000);
    const restarted = await backendProcess(t);
    assert.equal(await subscribers(), 2);
    const resumed = await resumeFeed(restarted.host, match.id, 1);
    const last = resumed.completed.seq;
    assert(last >= 3);
    await until(() => resumed.balls.length >= last && peer.balls.length > last, 7000);
    assert.deepEqual(resumed.balls.map(ball => ball.seq),
      Array.from({ length: last }, (_, i) => i + 2));
    assert.deepEqual(resumed.balls, peer.balls.slice(1, last + 1));
    const board = await (await fetch(base + '/scoreboard')).json();
    const history: { balls: { _id: string; seq: number; totalRuns: number }[] } =
      await (await fetch(base + '/balls?since=0')).json();
    assert.deepEqual(Object.keys(history), ['balls']);
    const final = board.recentDeliveries.at(-1).seq;
    const rows = history.balls.slice(0, final);
    assert.deepEqual(rows.map(row => row.seq),
      Array.from({ length: final }, (_, i) => i + 1));
    assert.equal(board.innings.totalRuns, rows.reduce((sum, row) => sum + row.totalRuns, 0));
    assert.equal(rows[last]._id, resumed.balls.at(-1)?.delivery._id);
    resumed.client.close();
    const current = await replay(restarted.host, match.publicId, final);
    assert.equal(current.balls.length, current.completed.seq - final);
    assert.deepEqual(outside.balls, []);
    await Promise.all([restarted.stop(), b.stop()]);
    assert.equal(await subscribers(), 0);
  });

test('adapter installation failure leaves the listener closed and no publisher attached',
  { skip: !process.env.REDIS_URL, timeout: 12000 }, async t => {
    const bus = new BallBus();
    const server = createServer(app);
    const io = attachSocketServer(server, bus);
    t.after(async () => { await io.close(); });
    const before = bus.listenerCount('committed');
    t.mock.method(io, 'adapter', () => { throw new Error('Installation failed'); }, { times: 1 });
    await assert.rejects(startBallDistribution(io, randomUUID(), bus), /Installation failed/);
    assert.equal(server.listening, false);
    assert.equal(bus.listenerCount('committed'), before);
  });

test('Redis adapter forwards across independent servers, deduplicates and restores a dropped subscription',
  { skip: !process.env.REDIS_URL, timeout: 18000 }, async t => {
    const channel = 'krikbuzz:test:' + randomUUID();
    const remote = new BallBus();
    const localServer = await setup(t, deliveryEvents, channel);
    const remoteServer = await setup(t, remote, channel);
    const a = localServer.adapter;
    const b = remoteServer.adapter;
    assert(a && b);
    app.locals.realtimeAvailable = a.available;
    t.after(() => { delete app.locals.realtimeAvailable; });
    const health = () => fetch('http://' + localServer.host + '/api/health/realtime');
    assert.equal((await health()).status, 200);
    assert.notEqual(a.publisher, a.subscriber);
    const { match, input } = await game();
    const local = await watchMatch(localServer.host, match.id);
    const viewer = await watchMatch(remoteServer.host, match.publicId);
    const outside = await watchMatch(remoteServer.host, (await fixture()).id);
    const received: number[] = [];
    remote.on('received', ball => received.push(ball.seq));
    await persistDelivery(input, 'one');
    await until(() => viewer.balls.length === 1);
    assert.deepEqual(received, [1]);
    localServer.io.serverSideEmit('match:committed', viewer.balls[0]);
    await until(() => received.length === 2);
    await viewer.flush();
    assert.equal(viewer.balls.length, 1);

    // Disconnect only the uniquely named subscriber owned by this test.
    const clients = await a.publisher.clientList();
    const sub = clients.find(c => c.name === b.name + '-subscriber');
    assert(sub);
    const restored = once(remote, 'resync');
    await a.publisher.clientKill({ filter: 'ID', id: sub.id });
    await restored;
    await persistDelivery(input, 'two');
    await until(() => viewer.balls.length === 2 && received.includes(2));

    await a.publisher.close();
    const degraded = await health();
    assert.equal(degraded.status, 503);
    assert.deepEqual(await degraded.json(), { status: 'degraded' });
    await persistDelivery(input, 'publisher-offline');
    await persistDelivery(input, 'later');
    await until(() => local.balls.length === 4);
    // A later packet triggers a MongoDB read for the missing sequence.
    await a.publisher.connect();
    assert.equal((await health()).status, 200);
    assert.equal(remote.listenerCount('received'), 3);
    localServer.io.serverSideEmit('match:committed', local.balls[3]);
    localServer.io.serverSideEmit('match:committed', local.balls[2]);
    await until(() => viewer.balls.length === 4);
    await persistDelivery(input, 'missed-final-publication');
    remote.emit('resync');
    await until(() => viewer.balls.length === 5);
    await Promise.all([local.flush(), viewer.flush(), outside.flush()]);
    assert.deepEqual(viewer.balls.map(ball => ball.seq), [1, 2, 3, 4, 5]);
    assert.deepEqual(viewer.balls, local.balls);
    assert.deepEqual(outside.balls, []);
    const room = localServer.io.in('match:' + match.id);
    const members = await room.fetchSockets();
    assert.equal(members.length, 2);
    for (const member of members) {
      assert.deepEqual(member.handshake.auth, {});
      assert.equal(member.handshake.headers.authorization, undefined);
    }
    await roomRequest(viewer.client, 'match:leave', { matchId: match.id });
    assert.equal((await room.fetchSockets()).length, 1);
    await persistDelivery(input, 'after-leave');
    await until(() => received.includes(6));
    await roomRequest(viewer.client, 'match:join', { matchId: match.publicId });
    assert.equal(viewer.balls.length, 5);
    const replayed = await replay(remoteServer.host, match.id, 4);
    assert.deepEqual(replayed.balls.map(ball => ball.seq), [5, 6]);
    await scheduleMatch(match._id);
    const lease = await claimDueMatch(match._id, 'adapter-test');
    assert(lease);
    await runTick(lease);
    await until(() => viewer.balls.length === 6 && local.balls.length === 7);
    await Promise.all([local.flush(), viewer.flush(), outside.flush()]);
    assert.equal(viewer.balls.at(-1)?.seq, 7);
    assert.deepEqual(viewer.balls.at(-1), local.balls.at(-1));
    assert.equal(viewer.balls.length, 6);
    assert.equal(local.balls.length, 7);
    assert.deepEqual(outside.balls, []);
  });

test('50 native WebSocket clients across two Redis-backed instances receive each live ball within one second',
  { skip: !process.env.REDIS_URL, timeout: 15000 }, async t => {
    const channel = 'krikbuzz:fanout:' + randomUUID();
    const local = await setup(t, deliveryEvents, channel);
    const remote = await setup(t, new BallBus(), channel);
    const { match, input } = await game();
    await persistDelivery(input, 'fanout-replay');
    const clients: Array<{ client: WebSocket; balls: number[]; receivedAt: number[] }> = [];
    t.after(() => clients.forEach(({ client }) => client.close()));

    async function watch(host: string, since = 0) {
      const client = new WebSocket(`ws://${host}/ws?matchId=${match.id}&since=${since}`);
      const balls: number[] = [];
      const receivedAt: number[] = [];
      client.addEventListener('message', ({ data }) => {
        const packet = JSON.parse(String(data));
        if (packet.type === 'ball' && Number.isSafeInteger(packet.seq)) {
          balls.push(packet.seq);
          receivedAt.push(Date.now());
        }
      });
      clients.push({ client, balls, receivedAt });
      await Promise.race([
        once(client, 'open'),
        delay(3000).then(() => { client.close(); throw new Error('Native WebSocket did not open'); }),
      ]);
      return { client, balls };
    }
    await Promise.all(Array.from({ length: 25 }, () => watch(local.host)));
    await Promise.all(Array.from({ length: 25 }, () => watch(remote.host)));
    await until(() => clients.every(({ balls }) => balls[0] === 1));

    const started = Date.now();
    await persistDelivery(input, 'fanout-live');
    await until(() => clients.every(({ balls }) => balls[1] === 2), 1000);
    assert(Date.now() - started < 1000, 'live fan-out exceeded one second');
    const latency = clients.map(({ receivedAt }) => receivedAt[1] - started);
    for (const { balls } of clients) assert.deepEqual(balls, [1, 2]);

    const disconnected = clients.shift()!;
    disconnected.client.close();
    await persistDelivery(input, 'fanout-missed');
    const resumed = await watch(local.host, 1);
    await until(() => resumed.balls[0] === 2 && resumed.balls[1] === 3);
    const resumedAt = Date.now();
    await persistDelivery(input, 'fanout-after-replay');
    await until(() => clients.every(({ balls }) => balls.at(-1) === 4), 1000);
    assert(Date.now() - resumedAt < 1000, 'post-reconnect live fan-out exceeded one second');
    for (const { balls } of clients.slice(0, -1)) assert.deepEqual(balls, [1, 2, 3, 4]);
    assert.deepEqual(resumed.balls, [2, 3, 4]);
    for (const { balls, receivedAt } of clients) {
      latency.push(receivedAt[balls.indexOf(4)] - resumedAt);
    }
    for (let seq = 5; seq <= 9; seq++) {
      const sent = Date.now();
      const delivery = seq > 6 ? { ...input, striker: input.nonStriker, nonStriker: input.striker } : input;
      await persistDelivery(delivery, 'fanout-repeat-' + seq);
      await until(() => clients.every(({ balls }) => balls.at(-1) === seq), 1000);
      for (const { balls, receivedAt } of clients) latency.push(receivedAt[balls.indexOf(seq)] - sent);
    }
    latency.sort((a, b) => a - b);
    assert(latency.at(-1)! < 1000, 'repeated live fan-out exceeded one second');
    console.log('Local fan-out:', JSON.stringify({ clients: clients.length, instances: 2,
      deliveries: 7, samples: latency.length, errors: 0, p50Ms: latency[Math.ceil(latency.length * .5) - 1],
      p95Ms: latency[Math.ceil(latency.length * .95) - 1], maxMs: latency.at(-1) }));
  });

test('committed balls reach both fans in order, excluding retries and other rooms',
  { timeout: 12000 }, async t => {
    const { host } = await setup(t);
    const match = await fixture();
    const other = await fixture();
    const second = await registerUser({ name: 'Viewer', email: 'viewer@example.org', password: randomUUID() });
    const a = await watchMatch(host, match.id);
    const b = await watchMatch(host, match.publicId, second.token);
    const outside = await watchMatch(host, other.id);
    const innings = await Innings.create({
      matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB',
    });
    const input = { matchId: match.id, inningsId: innings.id,
      striker: 'A', nonStriker: 'B', bowler: 'C', batRuns: 4 };
    const saved = await persistDelivery(input, 'first');
    await persistDelivery(input, 'first');
    await Promise.all([persistDelivery(input, 'second'), persistDelivery(input, 'third')]);
    await a.flush();
    assert.deepEqual(a.balls.map(ball => ball.seq), [1, 2, 3]);
    const first = a.balls[0];
    assert.equal(first.type, 'ball');
    assert.equal(first.matchId, match.id);
    assert.equal(first.inningsId, innings.id);
    assert.equal(first.delivery._id, saved.id);
    assert.equal(first.delivery.totalRuns, 4);
    assert.equal(first.delivery.timestamp, (await Delivery.findById(saved.id).orFail()).timestamp.toISOString());
    assert(!('eventHash' in first.delivery || 'eventId' in first.delivery));
    assert.deepEqual(a.balls.map(ball => ball.innings.totalRuns), [4, 8, 12]);
    deliveryEvents.emit('committed', first);
    deliveryEvents.emit('committed', a.balls[2]);
    await Promise.all([a.flush(), b.flush(), outside.flush()]);
    assert.equal(a.balls.length, 3);
    assert.deepEqual(b.balls, a.balls);
    assert.deepEqual(outside.balls, []);
    assert.deepEqual((await replay(host, match.publicId, 0)).balls, a.balls);
    assert.deepEqual((await replay(host, match.id, 1)).balls, a.balls.slice(1));
    assert.deepEqual(await replay(host, match.id, 3), {
      balls: [], completed: { matchId: match.id, seq: 3 },
    });
  });

test('replay handles empty history and rejects invalid, future and unknown cursors', { timeout: 8000 }, async t => {
  const { host } = await setup(t);
  const match = await fixture();
  assert.deepEqual(await replay(host, match.id, 0), {
    balls: [], completed: { matchId: match.id, seq: 0 },
  });
  for (const query of [
    '&since=0', '&matchId=bad%20id&since=0', '&matchId=missing&since=0',
    ...['', '1', '-1', '1.5', '3e2', '9007199254740992', '0&since=0']
      .map(value => '&matchId=' + match.id + '&since=' + value),
  ]) {
    const { client, packet } = await handshake(host, { token: fan.token }, query);
    client.close();
    assert.match(packet, /^44\{/, query);
  }
});

test('replay pages through innings in sequence and resumes after server restart',
  { timeout: 15000 }, async t => {
    const { host, io } = await setup(t);
    const match = await fixture();
    const first = await Innings.create({
      matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB',
      status: 'COMPLETED', totalRuns: 260, extras: { wides: 260 },
    });
    await Delivery.insertMany(Array.from({ length: 260 }, (_, i) => ({
      matchId: match._id, inningsId: first._id, seq: 260 - i, over: 1, ballInOver: 1,
      batsman: 'A', nonStriker: 'B', bowler: 'C', extras: { wides: 1 },
      totalRuns: 1, isLegalDelivery: false,
    })));
    const second = await Innings.create({
      matchId: match._id, inningsNumber: 2, battingTeam: 'teamB', bowlingTeam: 'teamA',
    });
    await Match.updateOne({ _id: match._id }, { currentInnings: 2, status: 'LIVE' });
    const input = { matchId: match.id, inningsId: second.id,
      striker: 'C', nonStriker: 'D', bowler: 'A', batRuns: 2 };
    assert.equal((await persistDelivery(input, 'first')).seq, 261);
    const all = await replay(host, match.publicId, 0);
    assert.deepEqual(all.balls.map(b => b.seq), Array.from({ length: 261 }, (_, i) => i + 1));
    assert.equal(all.balls[259].innings.status, 'COMPLETED');
    assert.equal(all.balls[259].innings.totalRuns, 260);
    assert.equal(all.balls[260].innings.totalRuns, 2);
    await io.close();
    await mongoose.disconnect();
    await connectTestDatabase(dbName);
    const restarted = await setup(t);
    assert.equal((await persistDelivery(input, 'second')).seq, 262);
    const tail = await replay(restarted.host, match.id, 259);
    assert.deepEqual(tail.balls.map(b => b.seq), [260, 261, 262]);
    assert.deepEqual(tail.balls.map(b => b.innings.totalRuns), [260, 2, 4]);
  });

test('simulator broadcasts only after its lease and scoring transaction commits',
  { timeout: 8000 }, async t => {
    const { host } = await setup(t);
    const match = await fixture();
    const viewer = await watchMatch(host, match.id);
    await scheduleMatch(match._id);
    const lease = await claimDueMatch(match._id, 'test');
    assert(lease);
    await assert.rejects(runTick({ ...lease, generation: lease.generation + 1 }), /lease lost/);
    await viewer.flush();
    assert.equal(await Delivery.countDocuments({ matchId: match.id }), 0);
    assert.equal(viewer.balls.length, 0);
    await runTick(lease);
    await viewer.flush();
    assert.deepEqual(viewer.balls.map(ball => ball.seq), [1]);
    assert.equal(viewer.balls[0].delivery._id, (await Delivery.findOne({ matchId: match.id }).orFail()).id);
  });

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
  const url = 'http://' + host + '/ws-io/?EIO=4&transport=polling';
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

test('a deleted account cannot join another room on its existing connection', { timeout: 5000 }, async t => {
  const { host, io } = await setup(t);
  const user = await registerUser({ name: 'Removed', email: 'removed@example.org', password: randomUUID() });
  const { client } = await connect(host, { token: user.token });
  const match = await fixture();
  await User.deleteOne({ _id: user.user.id });
  const closed = once(client, 'close');
  client.send('42' + JSON.stringify(['match:join', { matchId: match.id }]));
  await closed;
  assert(!io.sockets.adapter.rooms.has('match:' + match.id));
});

test('a token expiring during replay lookup cannot open a socket', { timeout: 5000 }, async t => {
  const { host, io } = await setup(t);
  const match = await fixture();
  const exp = Math.floor(Date.now() / 1000) + 10;
  const token = jwt.sign({ sub: fan.user.id, role: 'fan', exp }, secret);
  const exists = Match.exists.bind(Match);
  t.mock.method(Match, 'exists', (filter: mongoose.QueryFilter<typeof Match>) => {
    t.mock.method(Date, 'now', () => exp * 1000);
    return exists(filter);
  }, { times: 1 });
  const { client, packet } = await handshake(host, { token }, '&matchId=' + match.id + '&since=0');
  client.close();
  assert.equal(packet, '44{"message":"Unauthorized"}');
  assert.equal(io.sockets.sockets.size, 0);
});

test('open sockets lose access when their JWT expires', { timeout: 5000 }, async t => {
  const { host, io } = await setup(t);
  const token = jwt.sign({ sub: fan.user.id, role: 'fan' }, secret, { expiresIn: 2 });
  const { client, id } = await connect(host, { token });
  await once(client, 'close');
  assert(!io.sockets.sockets.has(id));
});

test('unsupported events and extra arguments cannot join rooms, and excessive requests disconnect',
  { timeout: 5000 }, async t => {
    const { host, io } = await setup(t);
    const { client, id } = await connect(host);
    const matchId = (await fixture()).id;
    client.send('42' + JSON.stringify(['match:committed', { matchId, seq: 1 }]));
    client.send('42' + JSON.stringify(['match:join', { matchId }, 'extra']));
    await roomRequest(client, 'match:join', { matchId: 'unknown' });
    assert.deepEqual(io.sockets.sockets.get(id)?.rooms, new Set([id]));
    const closed = once(client, 'close');
    for (let i = 0; i < 31; i++) client.send('42' + JSON.stringify(['match:join', { matchId }]));
    await closed;
    assert(!io.sockets.adapter.rooms.has('match:' + matchId));
  });

test('oversized messages are dropped before room processing', { timeout: 5000 }, async t => {
  const { host, io } = await setup(t);
  const { client, id } = await connect(host);
  const closed = once(client, 'close');
  client.send('42' + JSON.stringify(['match:join', { matchId: 'x'.repeat(8192) }]));
  await closed;
  await until(() => !io.sockets.sockets.has(id));
});

test('connection limit uses the peer address even with changing forwarded headers',
  { timeout: 10000 }, async t => {
    const { host } = await setup(t);
    const url = 'http://' + host + '/ws-io/?EIO=4&transport=polling';
    for (let i = 0; i < 60; i++) {
      const opened = await fetch(url);
      assert.equal(opened.status, 200);
      const sid = JSON.parse((await opened.text()).slice(1)).sid;
      await fetch(url + '&sid=' + sid, { method: 'POST', body: '1' });
    }
    const denied = await fetch(url, { headers: { 'X-Forwarded-For': '192.0.2.1' } });
    assert.equal(denied.status, 403);
  });

test('a polling client that stops reading cannot buffer unlimited updates', { timeout: 5000 }, async t => {
  const { host, io } = await setup(t);
  const url = 'http://' + host + '/ws-io/?EIO=4&transport=polling';
  const open = await (await fetch(url)).text();
  const session = url + '&sid=' + JSON.parse(open.slice(1)).sid;
  await fetch(session, { method: 'POST', body: '40' + JSON.stringify({ token: fan.token }) });
  const packet = await (await fetch(session)).text();
  const socket = io.sockets.sockets.get(JSON.parse(packet.slice(2)).sid);
  assert(socket);
  const disconnected = once(socket, 'disconnect');
  for (let seq = 1; seq <= 257; seq++) socket.emit('replay:complete', { matchId: 'demo', seq });
  await disconnected;
  assert.equal(io.sockets.sockets.size, 0);
});

test('interrupting replay removes membership and a fresh connection recovers history',
  { timeout: 8000 }, async t => {
    const { host, io } = await setup(t);
    const { match, input } = await game();
    await persistDelivery(input, 'before-interruption');
    const find = Delivery.find.bind(Delivery);
    let resume!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    let started!: () => void;
    const reading = new Promise<void>(resolve => { started = resolve; });
    t.mock.method(Delivery, 'find', (filter: mongoose.QueryFilter<typeof Delivery>) =>
      find(filter).pre(async () => { started(); await gate; }), { times: 1 });
    const { client } = await handshake(host, { token: fan.token }, '&matchId=' + match.id + '&since=0');
    await reading;
    try {
      client.close();
      await until(() => !io.sockets.adapter.rooms.has('match:' + match.id));
    } finally {
      resume();
    }
    const recovered = await replay(host, match.id, 0);
    assert.deepEqual(recovered.balls.map(ball => ball.seq), [1]);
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

test('Socket.IO uses /ws-io while /ws is reserved for native WebSockets', async t => {
  const { host } = await setup(t);
  const base = 'http://' + host;
  const query = '/?EIO=4&transport=polling';
  assert.equal((await fetch(base + '/socket.io' + query)).status, 404);
  const denied = await fetch(base + '/ws-io' + query, { headers: { Origin: 'https://blocked.invalid' } });
  assert.equal(denied.status, 403);
});

test('Demo counts authenticated tabs across servers and resumes the same sequence without Redis', async t => {
  const a = await setup(t);
  const b = await setup(t);
  const config = { always: false, idleMs: 350, intervalMs: 700 };
  const first = startSimulator(a.io, config);
  const second = startSimulator(b.io, config);
  t.after(async () => { await Promise.all([first.stop(), second.stop()]); });
  const jobs = mongoose.connection.db!.collection('match_simulations');
  async function waitCount(expected: number) {
    for (let i = 0; i < 120; i++) {
      const row = await jobs.findOne({ demo: true });
      if (row && (row.viewers ?? []).reduce((n: number, v: { count: number }) => n + v.count, 0) === expected) return row;
      await delay(30);
    }
    assert.fail('Demo viewer count did not reach ' + expected);
  }
  const job = await waitCount(0);
  const matchId = job._id;
  const count = () => Delivery.countDocuments({ matchId });
  const initial = await count();
  await delay(750);
  assert.equal(await count(), initial);
  const one = await resumeFeed(a.host, 'demo', initial);
  const tab = await resumeFeed(a.host, String(matchId), initial);
  const remote = await resumeFeed(b.host, 'demo', initial);
  assert.equal((await waitCount(3)).viewers.length, 2);
  one.client.close();
  tab.client.close();
  await waitCount(1);
  await delay(1100);
  assert(await count() >= initial + 2);
  remote.client.close();
  await waitCount(0);
  const returning = await resumeFeed(b.host, 'demo', 0);
  await waitCount(1);
  await until(() => returning.balls.length > returning.completed.seq);
  returning.client.close();
  await waitCount(0);
  await delay(450);
  const paused = await count();
  const score = await Innings.findOne({ matchId }).lean();
  await delay(850);
  assert.equal(await count(), paused);
  assert.deepEqual(await Innings.findOne({ matchId }).lean(), score);
  await first.stop();
  await second.stop();
  const restarted = startSimulator(a.io, config);
  t.after(() => restarted.stop());
  await delay(200);
  assert.equal(await count(), paused);
  const next = await resumeFeed(a.host, 'demo', paused);
  await until(() => next.balls.length > 0);
  assert.equal(next.balls[0].seq, paused + 1);
  assert.equal(next.balls[0].matchId, String(matchId));
  await controlSimulation(matchId, 'pause');
  next.client.close();
  await waitCount(0);
  const manual = await resumeFeed(a.host, 'demo', paused + 1);
  await waitCount(1);
  await delay(850);
  assert.equal(await count(), paused + 1);
  assert.equal(await simulatorState(matchId), 'paused');
  manual.client.close();
});
