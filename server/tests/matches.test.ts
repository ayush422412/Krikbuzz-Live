import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

async function request(path: string, status: number, token?: string, body?: unknown) {
  const response = await fetch(url + path, {
    method: body ? 'POST' : 'GET',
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
  await Promise.all([Match.init(), Innings.init(), User.init()]);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  url = 'http://127.0.0.1:' + address.port;
  const password = randomUUID();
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
