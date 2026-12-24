import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
  await Promise.all([User.init(), Match.init(), Prediction.init(), Innings.init(), Delivery.init()]);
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

test('shared demo and normal matches accept independent fan picks and reject duplicate aliases', async () => {
  const { match } = await fixture('demo');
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
