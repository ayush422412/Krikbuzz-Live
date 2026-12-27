import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { bootstrapAdmin } from '../src/services/bootstrapAdmin.ts';
import { claimDueMatch, scheduleMatch } from '../src/simulator/coordination.ts';
import { runTick } from '../src/simulator/tick.ts';
import { connectRedis, redisClient } from '../src/config/redis.ts';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { connectTestDatabase } from './database.ts';
import app from '../src/app.ts';
import Delivery from '../src/models/Delivery.ts';
import Innings from '../src/models/Innings.ts';
import Match from '../src/models/Match.ts';
import Prediction from '../src/models/Prediction.ts';
import User from '../src/models/User.ts';
import { ensureDemoMatch } from '../src/services/matchService.ts';
import { reserveAuthRequest, reserveLogin } from '../src/services/rateLimit.ts';

const dbName = 'match_test_' + randomUUID();
const fixture = {
  title: 'Alpha vs Beta', format: 'T20' as const, venue: 'City Ground',
  startTime: '2030-03-01T12:00:00Z',
  teamA: { name: 'Alpha', code: 'AL' },
  teamB: { name: 'Beta', code: 'BT' },
};
let server: ReturnType<typeof app.listen>;
let url: string;
let fan: string;
let admin: string;

async function request(path: string, status: number, token?: string, body?: unknown, method?: string) {
  const response = await fetch(url + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, status, path);
  return response.json();
}

before(async () => {
  process.env.JWT_SECRET = randomUUID();
  process.env.JWT_EXPIRES_IN = '1h';
  await connectTestDatabase(dbName);
  if (process.env.REDIS_URL) await connectRedis();
  await Promise.all([Match.init(), Innings.init(), User.init()]);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  url = 'http://127.0.0.1:' + address.port;
  const password = 'Aa1!' + randomUUID();
  const signup = async (email: string) => request('/api/auth/signup', 201, undefined, {
    name: 'Tester', email, password,
  });
  await signup('fan@example.org');
  fan = (await request('/api/auth/login', 200, undefined, { email: 'fan@example.org', password })).token;
  const account = await signup('staff@example.org');
  await User.updateOne({ _id: account.user.id }, { role: 'admin' });
  admin = account.token;
});

after(async () => {
  if (redisClient?.isOpen) redisClient.destroy();
  server?.close();
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('existing root, health and authentication routes', async () => {
  assert.equal(await (await fetch(url + '/')).text(), 'Krikbuzz Live backend is running.');
  assert.deepEqual(await request('/api/health', 200), { status: 'ok' });
  assert.equal((await request('/api/auth/me', 200, fan)).role, 'fan');
  await request('/api/auth/admin-test', 403, fan);
  await request('/api/auth/admin-test', 200, admin);
});

test('login rejects attempts after the shared limit and returns Retry-After', async () => {
  const email = randomUUID() + '@example.org';
  const releases: Array<() => Promise<void>> = [];
  try {
    for (let i = 0; i < 10; i++) {
      const slot = await reserveLogin(email);
      assert.equal(slot.status, 'reserved');
      if (slot.status === 'reserved') releases.push(slot.release);
    }
    const response = await fetch(url + '/api/auth/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password' }) });
    assert.equal(response.status, 429);
    assert(Number(response.headers.get('Retry-After')) > 0);
  } finally {
    await Promise.all(releases.map(release => release()));
  }
});

test('signup and login share a limit for the same peer address', async () => {
  const releases: Array<() => Promise<void>> = [];
  try {
    for (let i = 0; i < 120; i++) {
      const slot = await reserveAuthRequest('127.0.0.1');
      if (slot.status === 'limited') break;
      assert.equal(slot.status, 'reserved');
      if (slot.status === 'reserved') releases.push(slot.release);
    }
    await request('/api/auth/signup', 429, undefined, {
      name: 'Limited', email: randomUUID() + '@example.org', password: 'Aa1!' + randomUUID(),
    });
    await request('/api/auth/login', 429, undefined, { email: 'fan@example.org', password: 'password' });
  } finally {
    await Promise.all(releases.map(release => release()));
  }
});

test('development bootstrap is idempotent and production requires explicit credentials', async () => {
  const dev = { NODE_ENV: 'development' };
  const email = 'admin@krikbuzz.local';
  await assert.rejects(bootstrapAdmin({ NODE_ENV: 'production' }));
  await assert.rejects(bootstrapAdmin({ NODE_ENV: 'production', ADMIN_EMAIL: email, ADMIN_PASSWORD: 'Admin@12345' }));
  await Promise.all([bootstrapAdmin(dev), bootstrapAdmin(dev)]);
  await bootstrapAdmin({ ...dev, ADMIN_PASSWORD: 'Aa1!' + randomUUID() });
  assert.equal(await User.countDocuments({ email }), 1);
  const login = await request('/api/auth/login', 200, undefined, { email, password: 'Admin@12345Live!' });
  assert.equal(login.user.role, 'admin');
  assert(!('password' in login.user));
  await assert.rejects(bootstrapAdmin({ ...dev, ADMIN_EMAIL: 'fan@example.org' }));
  const override = { NODE_ENV: 'production', ADMIN_EMAIL: randomUUID() + '@example.org', ADMIN_PASSWORD: 'Aa1!' + randomUUID() };
  await bootstrapAdmin(override);
  await request('/api/auth/login', 401, undefined, { email: override.ADMIN_EMAIL, password: randomUUID() });
  await request('/api/auth/login', 200, undefined, { email: override.ADMIN_EMAIL, password: override.ADMIN_PASSWORD });
});

test('squad editing, protected uploads and simulator state transitions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'krikbuzz-images-'));
  process.env.IMAGE_DIR = dir;
  t.after(async () => { delete process.env.IMAGE_DIR; await rm(dir, { recursive: true }); });
  async function upload(token: string, bytes: Buffer, status: number) {
    const response = await fetch(url + '/api/images', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/png' },
      body: new Uint8Array(bytes),
    });
    assert.equal(response.status, status);
    return (await response.json()).url as string;
  }
  const image = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } }).png().toBuffer();
  await upload(fan, image, 403);
  await upload(admin, Buffer.from('invalid'), 400);
  await upload(admin, Buffer.alloc(2097153), 413);
  const photo = await upload(admin, image, 201);
  const replacement = await upload(admin, image, 201);
  assert.notEqual(photo, replacement);
  const player = { name: 'A One', role: 'batter', imageUrl: photo };
  const teamA = { ...fixture.teamA, players: [player, { name: 'A Two', role: 'all-rounder' }] };
  const teamB = { ...fixture.teamB, players: [{ name: 'B One', role: 'bowler' }, { name: 'B Two', role: 'batter' }] };
  await request('/api/matches', 400, admin, { ...fixture, teamA: { ...teamA, players: [player, { ...player, name: 'a  ONE' }] } });
  const match = await request('/api/matches', 201, admin, { ...fixture, teamA, teamB });
  const id = new mongoose.Types.ObjectId(match._id);
  const path = '/api/matches/' + match.publicId;
  const control = path + '/simulate';
  await request('/api/matches/admin/overview', 403, fan);
  await request(control, 403, fan);
  await request(path, 403, fan, { title: 'Change' }, 'PATCH');
  for (const action of ['start', 'pause', 'resume', 'stop']) await request(control, 403, fan, { action });
  const edited = await request(path, 200, admin, { venue: 'West', startTime: fixture.startTime, teamA: { logoUrl: null, players: [
    { ...player, imageUrl: replacement }, teamA.players[1],
  ] } }, 'PATCH');
  assert.equal(edited.teamB.players.length, 2);
  assert.equal((await fetch(url + photo)).status, 404);
  assert.equal((await fetch(url + replacement)).headers.get('content-type'), 'image/webp');
  await request(control, 400, admin, { action: 'score' });
  await request(control, 202, admin, { action: 'start' });
  const stale = await claimDueMatch(id, 'worker');
  assert(stale);
  await request(control, 200, admin, { action: 'pause' });
  await assert.rejects(runTick(stale));
  assert.equal(await claimDueMatch(id, 'worker'), null);
  assert.equal((await request(control, 200, admin)).state, 'paused');
  await request(control, 200, admin, { action: 'resume' });
  const lease = await claimDueMatch(id, 'other');
  assert(lease);
  if (process.env.REDIS_URL) {
    const redis = await connectRedis();
    t.after(() => redis.destroy());
    const key = 'krikbuzz:tick:' + id;
    await redis.set(key, 'another-owner', { PX: 2000 });
    await assert.rejects(runTick(lease), /busy/);
    assert.equal(await redis.get(key), 'another-owner');
    await redis.del(key);
  }
  await runTick(lease);
  await request(path, 409, admin, { teamA: { players: [] } }, 'PATCH');
  await request(control, 200, admin, { action: 'stop' });
  await scheduleMatch(id);
  assert.equal(await claimDueMatch(id, 'worker'), null);
  assert.equal((await request(control, 200, admin)).state, 'stopped');
  await request(control, 202, admin, { action: 'start' });
  const restarted = await claimDueMatch(id, 'worker');
  assert(restarted);
  await runTick(restarted);
  const { balls } = await request(path + '/balls', 200);
  assert.deepEqual(balls.map((b: { seq: number }) => b.seq), [1, 2]);
  assert.equal(balls[0].batsman, 'A One');
  assert.equal(balls[0].bowler, 'B One');
  await Match.deleteOne({ _id: id });
  await mongoose.connection.db!.collection('match_simulations').deleteOne({ _id: id });
});

test('simulation requires admin and schedules one durable job across both identifiers', async () => {
  const match = await Match.create(fixture);
  const path = '/api/matches/' + match.publicId + '/simulate';
  await request(path, 401, undefined, {});
  await request(path, 403, fan, {});
  await request('/api/matches/bad%20id/simulate', 400, admin, {});
  await request('/api/matches/unknown/simulate', 404, admin, {});
  assert.equal((await request(path, 202, admin, {})).state, 'scheduled');
  const again = await request('/api/matches/' + match.id + '/simulate', 200, admin, {});
  assert.equal(again.state, 'already_scheduled');
  const jobs = mongoose.connection.db!.collection('match_simulations');
  assert.equal(await jobs.countDocuments({ _id: match._id }), 1);
  await jobs.deleteOne({ _id: match._id });
  await Match.updateOne({ _id: match._id }, { status: 'COMPLETED' });
  await request(path, 409, admin, {});
  assert.equal(await jobs.countDocuments({ _id: match._id }), 0);
  await match.deleteOne();
});

test('model validation and match indexes', async () => {
  const match = new Match(fixture);
  await match.validate();
  await assert.rejects(new Match({ ...fixture, teamB: fixture.teamA }).validate());
  const innings = new Innings({ matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB' });
  await innings.validate();
  innings.totalWickets = 11;
  await assert.rejects(innings.validate());
  const delivery = new Delivery({
    matchId: match._id, inningsId: innings._id, seq: 1, over: 1, ballInOver: 1,
    batsman: 'A', nonStriker: 'B', bowler: 'C', extras: { wides: 1 },
  });
  await delivery.validate();
  assert.equal(delivery.isLegalDelivery, false);
  const prediction = new Prediction({
    userId: new mongoose.Types.ObjectId(), matchId: match._id, innings: 1, over: 1, bucket: '0-5',
  });
  await prediction.validate();
  prediction.over = 0;
  await assert.rejects(prediction.validate());
  const indexes = await Match.collection.indexes();
  assert(indexes.some(index => index.key.publicId === 1 && index.unique));
});

test('creation requires admin and only accepts match details', async () => {
  await request('/api/matches', 401, undefined, fixture);
  await request('/api/matches', 403, fan, fixture);
  for (const invalid of [
    { publicId: 'demo' }, { role: 'admin' }, { status: 'LIVE' }, { currentInnings: 2 },
    { teamA: fixture.teamB }, { teamB: { ...fixture.teamB, extra: 1 } },
    { venue: ' ' }, { startTime: 'invalid' }, { format: 'OTHER' },
  ]) {
    await request('/api/matches', 400, admin, { ...fixture, ...invalid });
  }
  const created = await request('/api/matches', 201, admin, fixture);
  assert.equal(created.status, 'UPCOMING');
  assert.equal(created.currentInnings, 1);
  assert(created.publicId && created.publicId !== 'demo');
  for (const id of [created._id, created.publicId]) {
    const match = await request('/api/matches/' + id, 200);
    assert.equal(match._id, created._id);
    assert.deepEqual(match.innings, []);
    assert.equal(match.currentScore, null);
  }
  await request('/api/matches/unknown', 404);
  await request('/api/matches/' + new mongoose.Types.ObjectId(), 404);
});

test('demo lookup is read-only and internal setup is idempotent', async () => {
  await request('/api/matches/demo', 404);
  const first = await ensureDemoMatch(fixture);
  const again = await ensureDemoMatch({ ...fixture, title: 'Do not overwrite' });
  assert.equal(String(first._id), String(again._id));
  assert.equal((await request('/api/matches/demo', 200)).title, fixture.title);
  assert.equal(await Match.countDocuments({ publicId: 'demo' }), 1);
  await assert.rejects(Match.create({ ...fixture, publicId: 'demo' }), { code: 11000 });
});

test('status filters, stable pagination and current innings scores', async () => {
  const live = await Match.create({ ...fixture, status: 'LIVE', currentInnings: 2 });
  await Match.create({ ...fixture, status: 'COMPLETED' });
  await Match.create(fixture);
  await Innings.create([
    { matchId: live.id, inningsNumber: 2, battingTeam: 'teamB', bowlingTeam: 'teamA', totalRuns: 42, legalBalls: 30 },
    { matchId: live.id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB', totalRuns: 130 },
  ]);
  const all = await request('/api/matches', 200);
  assert.equal(all.matches.length, await Match.countDocuments());
  assert.equal(all.pagination.limit, 20);
  for (const status of ['LIVE', 'UPCOMING', 'COMPLETED'] as const) {
    const page = await request('/api/matches?status=' + status, 200);
    assert.equal(page.pagination.total, await Match.countDocuments({ status }));
    assert(page.matches.length > 0);
    for (const match of page.matches) assert.equal(match.status, status);
    if (status === 'LIVE') assert.equal(page.matches[0].currentScore.totalRuns, 42);
  }
  const detail = await request('/api/matches/' + live.id, 200);
  assert.equal(detail.innings[0].inningsNumber, 1);
  assert.equal(detail.currentScore.legalBalls, 30);
  const second = await request('/api/matches?page=2&limit=1', 200);
  assert.deepEqual(second.matches, all.matches.slice(1, 2));
  assert.equal(second.pagination.totalPages, all.matches.length);
  for (const query of ['page=0', 'limit=101', 'status=bad', 'page=1.5']) {
    await request('/api/matches?' + query, 400);
  }
});
