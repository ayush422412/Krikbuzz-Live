import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import OverResult from '../src/models/OverResult.ts';
import { deliveryEvents, deliveryTransaction } from '../src/services/deliveryTransaction.ts';
import { pointsFor, runBucket, scorePendingOvers, startPredictionScoring } from '../src/services/predictionScoring.ts';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import app from '../src/app.ts';
import Delivery from '../src/models/Delivery.ts';
import Innings from '../src/models/Innings.ts';
import Match from '../src/models/Match.ts';
import Prediction from '../src/models/Prediction.ts';
import User from '../src/models/User.ts';
import { registerUser } from '../src/services/authService.ts';
import { persistDelivery } from '../src/services/deliveryService.ts';
import { connectTestDatabase } from './database.ts';
import { connectRedis, redisClient } from '../src/config/redis.ts';
import { cachedRankings } from '../src/services/leaderboardCache.ts';
import { pruneDemoHistory } from '../src/simulator/demo.ts';

const dbName = 'predictions_test_' + randomUUID();
const pick = { innings: 1, over: 2, bucket: '6-10' } as const;
let server: ReturnType<typeof app.listen>;
let base: string;
let fan: Awaited<ReturnType<typeof registerUser>>;
let admin: string;

async function account(name: string) {
  return registerUser({ name, email: randomUUID() + '@example.org', password: randomUUID() });
}

before(async () => {
  process.env.JWT_SECRET = randomUUID();
  process.env.JWT_EXPIRES_IN = '1h';
  await connectTestDatabase(dbName);
  await Promise.all([User.init(), Match.init(), Prediction.init(), Innings.init(), Delivery.init(), OverResult.init()]);
  fan = await account('Fan');
  const staff = await account('Staff');
  await User.updateOne({ _id: staff.user.id }, { role: 'admin' });
  admin = staff.token;
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  base = 'http://127.0.0.1:' + address.port + '/api/matches/';
});

after(async () => {
  if (redisClient?.isOpen) redisClient.destroy();
  server?.close();
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function fixture(publicId: string = randomUUID()) {
  const match = await Match.create({
    publicId, title: 'A vs B', format: 'T20', status: 'LIVE', venue: 'Ground', startTime: new Date(),
    teamA: { name: 'Alpha', code: 'AL' }, teamB: { name: 'Beta', code: 'BT' },
  });
  const innings = await Innings.create({
    matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB',
  });
  const ball = {
    matchId: String(match._id), inningsId: String(innings._id),
    striker: 'A', nonStriker: 'B', bowler: 'C', batRuns: 0,
  };
  return { match, innings, ball };
}

function post(id: string, body: unknown = pick, token = fan.token) {
  return fetch(base + id + '/predictions', {
    method: 'POST', headers: {
      'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }),
    }, body: JSON.stringify(body),
  });
}

async function rankings(id: string, query = '', status = 200) {
  const response = await fetch(base + id + '/leaderboard' + query);
  assert.equal(response.status, status);
  return response.json();
}

async function dotOver(ball: Awaited<ReturnType<typeof fixture>>['ball']) {
  for (let i = 0; i < 6; i++) await persistDelivery(ball, randomUUID());
  await scorePendingOvers();
}

test('shared demo and normal matches reject duplicate aliases and keep separate rankings', async () => {
  const { match, ball } = await fixture('demo');
  const response = await post('demo');
  assert.equal(response.status, 201);
  const { prediction } = await response.json();
  assert.equal(prediction.matchId, match.id);
  assert.equal(prediction.userId, fan.user.id);
  assert.equal(prediction.bucket, pick.bucket);
  assert.equal(prediction.status, 'pending');
  assert.equal(prediction.points, 0);
  assert(prediction.createdAt && prediction.updatedAt);
  assert.equal((await post(match.id)).status, 409);
  const normal = await fixture();
  const results = await Promise.all([post(normal.match.publicId), post(normal.match.id)]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.deepEqual((await rankings('demo')).leaderboard, []);
  const global = new URL('/api/leaderboard', base);
  assert.deepEqual((await (await fetch(global)).json()).leaderboard, []);
  assert.equal((await fetch(global + '?page=0')).status, 400);
  assert.equal((await post('demo', { ...pick, over: 1 })).status, 201);
  await dotOver(ball);
  const demo = await rankings('demo');
  assert.deepEqual(demo.leaderboard, [{
    rank: 1, userId: fan.user.id, name: fan.user.name, points: 3, predictionsScored: 1, exactPredictions: 0,
  }]);
  assert.deepEqual(await rankings(match.id), demo);
  assert.deepEqual((await rankings(normal.match.id)).leaderboard, []);
  assert.equal((await post(normal.match.id, { ...pick, over: 1, bucket: '0-5' })).status, 201);
  await dotOver(normal.ball);
  assert.equal((await rankings(normal.match.publicId)).leaderboard[0].points, 10);
  assert.deepEqual(await rankings('demo'), demo);
  assert.deepEqual((await (await fetch(global)).json()).leaderboard, [{
    ...demo.leaderboard[0], points: 13, predictionsScored: 2, exactPredictions: 1,
  }]);
});

test('global points survive repeated Demo cleanup and ties span pages', async () => {
  const other = await account('Challenger');
  const retired = await fixture('demo-0000000001');
  const second = await fixture('demo-0000000002');
  const third = await fixture('demo-0000000003');
  await Prediction.create([
    { ...pick, userId: other.user.id, matchId: retired.match.id, status: 'scored', points: 10 },
    { ...pick, userId: other.user.id, matchId: second.match.id, status: 'scored', points: 3 },
  ]);
  await Match.updateMany({ publicId: /^demo-/ }, { status: 'COMPLETED' });
  const url = new URL('/api/leaderboard', base);
  const before = await (await fetch(url)).json();
  assert.deepEqual(before.leaderboard.map((row: {rank: number}) => row.rank), [1, 1]);
  await pruneDemoHistory();
  await pruneDemoHistory();
  assert.equal(await Prediction.countDocuments({ matchId: retired.match.id }), 0);
  assert.deepEqual(await (await fetch(url)).json(), before);
  assert.deepEqual((await (await fetch(url + '?page=2&limit=1')).json()).leaderboard, before.leaderboard.slice(1));
  assert.equal((await rankings(second.match.id)).leaderboard[0].points, 3);
  assert.deepEqual((await rankings(third.match.id)).leaderboard, []);
});

test('leaderboard rejects unknown matches and invalid pagination', async () => {
  const { match } = await fixture();
  await rankings('bad%20id', '', 400);
  await rankings('unknown', '', 404);
  await rankings(new mongoose.Types.ObjectId().toString(), '', 404);
  for (const query of ['page=0', 'limit=101', 'limit=-1', 'status=LIVE', 'page=2.5']) {
    await rankings(match.id, '?' + query, 400);
  }
  assert.deepEqual(await rankings(match.id), {
    leaderboard: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  });
});

test('fan reads only their own pick with strict query fields', async () => {
  const { match } = await fixture();
  const other = await account('Other');
  const path = base + match.publicId + '/predictions/me?innings=1&over=2';
  const get = (token: string, extra = '') => fetch(path + extra, {
    headers: { Authorization: 'Bearer ' + token },
  });
  assert.equal((await fetch(path)).status, 401);
  assert.equal((await get(admin)).status, 403);
  assert.equal((await post(match.id)).status, 201);
  assert.deepEqual(await (await get(other.token)).json(), { prediction: null });
  assert.equal((await get(other.token, '&userId=' + fan.user.id)).status, 400);
  assert.equal((await get(fan.token, '&over=1')).status, 400);
  const mine = await get(fan.token);
  assert.equal(mine.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await mine.json(), { prediction: { ...pick, points: 0, status: 'pending' } });
});

test('points aggregate per fan, ties span pages, and responses contain only public fields', async () => {
  const { match, ball } = await fixture();
  const [peer, third, pending] = await Promise.all([account('Peer'), account('Third'), account('Pending')]);
  const tied = [fan, peer].sort((a, b) => a.user.id.localeCompare(b.user.id));
  for (const viewer of [...tied, third]) {
    for (const over of [1, 2]) {
      const bucket = viewer === third ? '11+' : over === 1 ? '0-5' : '6-10';
      assert.equal((await post(match.id, { ...pick, over, bucket }, viewer.token)).status, 201);
    }
  }
  assert.equal((await post(match.id, { ...pick, over: 3 }, pending.token)).status, 201);
  await dotOver(ball);
  await dotOver({ ...ball, striker: ball.nonStriker, nonStriker: ball.striker });
  const expected = [...tied, third].map(({ user }, index) => ({
    name: user.name, userId: user.id, points: index === 2 ? 0 : 13,
    rank: index === 2 ? 3 : 1, exactPredictions: index === 2 ? 0 : 1, predictionsScored: 2,
  }));
  assert.deepEqual((await rankings(match.id)).leaderboard, expected);
  for (const page of [1, 2, 3, 4]) {
    assert.deepEqual(await rankings(match.publicId, '?limit=1&page=' + page), {
      leaderboard: expected.slice(page - 1, page), pagination: { page, limit: 1, total: 3, totalPages: 3 },
    });
  }
});

test('scoring clears cached pages and prevents stale in-flight fills', { skip: !process.env.REDIS_URL }, async () => {
  const redis = await connectRedis();
  const { match, ball } = await fixture();
  const key = 'krikbuzz:leaderboard:v1:' + match.id;
  assert.equal((await post(match.id, { ...pick, over: 1 })).status, 201);
  const empty = await rankings(match.id);
  assert.deepEqual(JSON.parse((await redis.get(key))!), empty);
  await dotOver(ball);
  assert.equal(await redis.get(key), null);
  await cachedRankings(match._id, async () => {
    await redis.del(key);
    return empty;
  });
  assert.equal(await redis.get(key), null);
  const updated = await rankings(match.id);
  assert.equal(updated.leaderboard[0].points, 3);
  assert.deepEqual(await rankings(match.publicId), updated);
  await redis.del(key);
  redis.destroy();
  assert.deepEqual(await rankings(match.id), updated);
});

test('authentication, strict payload, match identifier and format checks', async () => {
  const { match } = await fixture();
  assert.equal((await post(match.id, pick, '')).status, 401);
  assert.equal((await post(match.id, pick, admin)).status, 403);
  assert.equal((await post('bad%20id')).status, 400);
  assert.equal((await post('unknown')).status, 404);
  for (const invalid of [{ bucket: '11' }, { over: 0 }, { over: 2.5 }, { over: 21 },
    { innings: 0 }, { innings: 3 }, { userId: fan.user.id }, { locked: false }, { points: 10 }]) {
    assert.equal((await post(match.id, { ...pick, ...invalid })).status, 400);
  }
  await Match.updateOne({ _id: match._id }, { status: 'COMPLETED' });
  assert.equal((await post(match.id)).status, 409);
  assert.equal(await Prediction.countDocuments({ matchId: match._id }), 0);
});

test('even a wide opens the over and locks picks before any legal ball', async () => {
  const { match, ball } = await fixture();
  await persistDelivery({ ...ball, extras: { wides: 1 } }, randomUUID());
  const late = await post(match.id, { ...pick, over: 1 });
  assert.equal(late.status, 409);
  assert.match((await late.json()).error, /locked/);
  assert.equal((await post(match.id)).status, 201);
});

test('schema validation and unique compound index enforce one pick per fan and over', async () => {
  const { match } = await fixture();
  const input = { ...pick, matchId: match._id, userId: fan.user.id };
  for (const invalid of [{ bucket: 'bad' }, { innings: 5 }, { over: -1 }, { status: 'open' }, { points: -1 }]) {
    await assert.rejects(new Prediction({ ...input, ...invalid }).validate(), mongoose.Error.ValidationError);
  }
  await Prediction.create(input);
  await assert.rejects(Prediction.create({ ...input, bucket: '11+' }), { code: 11000 });
});

test('a submission racing an uncommitted first ball retries against locked history', async () => {
  const { match, ball } = await fixture();
  const first = { ...pick, over: 1 };
  let request: Promise<Response> | undefined;
  await deliveryTransaction(match.id, async tx => {
    await persistDelivery({ ...ball, extras: { noBalls: 1 } }, randomUUID(), tx);
    request ??= post(match.publicId, first);
    await delay(100);
  });
  assert.equal((await request)?.status, 409);
  assert.equal(await Prediction.countDocuments({ matchId: match._id }), 0);
  assert.equal((await post(match.id, first)).status, 409);
});

test('bucket boundaries and adjacent scores are symmetric', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 35].map(runBucket), ['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  assert.equal(pointsFor('0-5', '6-10'), 3);
  assert.equal(pointsFor('6-10', '0-5'), 3);
  assert.equal(pointsFor('11+', '6-10'), 3);
  assert.equal(pointsFor('11+', '0-5'), 0);
  assert.equal(pointsFor('6-10', '6-10'), 10);
});

test('six legal balls close one result, counting extras once and scoring every fan once', async () => {
  const { match, ball } = await fixture();
  const [second, third] = await Promise.all([account('Two'), account('Three')]);
  for (const [token, bucket] of [[fan.token, '11+'], [second.token, '6-10'], [third.token, '0-5']]) {
    assert.equal((await post(match.id, { ...pick, bucket, over: 1 }, token)).status, 201);
  }
  const filter = { matchId: match._id, innings: 1, over: 1 };
  for (const extras of [{ wides: 1 }, { noBalls: 1 }, { byes: 2 }, { legByes: 2 }, { penaltyRuns: 5 }, {}, {}]) {
    await persistDelivery({ ...ball, extras }, randomUUID());
  }
  await scorePendingOvers();
  assert.equal(await OverResult.countDocuments(filter), 0);
  assert.equal(await Prediction.countDocuments({ ...filter, status: 'pending' }), 3);
  const event = randomUUID();
  await persistDelivery({ ...ball, batRuns: 4 }, event);
  await persistDelivery({ ...ball, batRuns: 4 }, event);
  assert.equal(await OverResult.countDocuments(filter), 1);
  await Promise.all([scorePendingOvers(), scorePendingOvers()]);
  const result = await OverResult.findOne(filter).orFail();
  assert.equal(result.totalRuns, 15);
  assert.equal(result.bucket, '11+');
  assert(result.scored);
  const rows = await Prediction.find(filter).sort({ points: -1 }).lean();
  assert.deepEqual(rows.map(row => row.points), [10, 3, 0]);
  assert(rows.every(row => row.status === 'scored'));
  await scorePendingOvers();
  assert.deepEqual(await Prediction.find(filter).sort({ points: -1 }).lean(), rows);
});

test('a chase ending on a wide settles the partial over on worker startup', async () => {
  const { match, innings, ball } = await fixture();
  await Innings.updateOne({ _id: innings._id }, { $set: { 'scoringState.target': 1 } });
  assert.equal((await post(match.id, { ...pick, over: 1, bucket: '0-5' })).status, 201);
  await persistDelivery({ ...ball, extras: { wides: 1 } }, randomUUID());
  const filter = { matchId: match._id };
  assert(await OverResult.exists({ ...filter, scored: false }));
  const worker = startPredictionScoring();
  try {
    for (let n = 0; n < 40 && !await OverResult.exists({ ...filter, scored: true }); n++) await delay(50);
  } finally {
    await worker.stop();
  }
  assert(await OverResult.exists({ ...filter, totalRuns: 1, bucket: '0-5', scored: true }));
  assert(await Prediction.exists({ ...filter, status: 'scored', points: 10 }));
});

test('a failed final marker retries without rewriting scored predictions or broadcasting again', async t => {
  const { match, innings, ball } = await fixture();
  const filter = { matchId: match._id };
  await Innings.updateOne(filter, { $set: { 'scoringState.target': 4 } });
  assert.equal((await post(match.id, { ...pick, over: 1 })).status, 201);
  const sequences: number[] = [];
  const listener = (event: { matchId: string; seq: number }) => {
    if (event.matchId === match.id) sequences.push(event.seq);
  };
  deliveryEvents.on('committed', listener);
  t.after(() => { deliveryEvents.off('committed', listener); });
  const winningBall = { ...ball, batRuns: 4 };
  await assert.rejects(deliveryTransaction(match.id, async tx => {
    await persistDelivery(winningBall, 'winner', tx);
    throw new Error('Abort closing ball');
  }), /Abort closing ball/);
  assert.equal(await OverResult.countDocuments(filter), 0);
  assert.deepEqual(sequences, []);
  await persistDelivery(winningBall, 'winner');
  assert.deepEqual(sequences, [1]);
  assert(await OverResult.exists({ ...filter, inningsId: innings._id, scored: false }));
  t.mock.method(OverResult, 'updateOne', () => { throw new Error('Interrupted'); }, { times: 1 });
  await scorePendingOvers();
  const saved = await Prediction.findOne(filter).lean().orFail();
  assert.equal(saved.status, 'scored');
  assert.equal(saved.points, 3);
  assert(await OverResult.exists({ ...filter, scored: false }));
  await scorePendingOvers();
  assert.deepEqual(await Prediction.findOne(filter).lean(), saved);
  assert(await OverResult.exists({ ...filter, totalRuns: 4, scored: true }));
  assert.deepEqual(sequences, [1]);
});
