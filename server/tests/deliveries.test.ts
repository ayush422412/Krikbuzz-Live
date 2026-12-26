import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import app from '../src/app.ts';
import Delivery from '../src/models/Delivery.ts';
import Innings from '../src/models/Innings.ts';
import Match from '../src/models/Match.ts';
import { persistDelivery } from '../src/services/deliveryService.ts';
import { connectTestDatabase } from './database.ts';
import { connectRedis, redisClient } from '../src/config/redis.ts';
import { matchVersion } from '../src/repositories/matchRepository.ts';
import { scoreboardKey } from '../src/services/scoreboardCache.ts';

const dbName = 'deliveries_test_' + randomUUID();
let server: ReturnType<typeof app.listen>;
let base: string;

before(async () => {
  await connectTestDatabase(dbName);
  await Promise.all([Match.init(), Innings.init(), Delivery.init()]);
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

async function fixture() {
  const match = await Match.create({
    title: 'A vs B', format: 'T20', status: 'LIVE', venue: 'Ground', startTime: new Date(),
    teamA: { name: 'Alpha', code: 'AL' }, teamB: { name: 'Beta', code: 'BT' },
  });
  const innings = await Innings.create({
    matchId: match._id, inningsNumber: 1, battingTeam: 'teamA', bowlingTeam: 'teamB',
  });
  const ball = {
    matchId: match._id.toString(), inningsId: innings._id.toString(),
    striker: 'A', nonStriker: 'B', bowler: 'C', batRuns: 0,
  };
  return { match, innings, ball };
}

async function get(path: string, status = 200) {
  const response = await fetch(base + path);
  assert.equal(response.status, status, path);
  return response.json();
}

test('scoreboard keeps the latest 18 deliveries in order without trimming history', async () => {
  const { match, ball } = await fixture();
  for (let i = 1; i <= 20; i++) {
    await persistDelivery({ ...ball, extras: { wides: 1 } }, 'wide-' + i);
  }
  const board = await get(match.id + '/scoreboard');
  assert.deepEqual(board.recentDeliveries.map((d: { seq: number }) => d.seq),
    Array.from({ length: 18 }, (_, i) => i + 3));
  assert.equal((await get(match.id + '/balls')).balls.length, 20);
});

test('MongoDB scoreboard without Redis covers live and completed innings', async () => {
  const { match, ball, innings } = await fixture();
  await get('bad%20id/scoreboard', 400);
  await get('unknown/scoreboard', 404);
  await persistDelivery({ ...ball, extras: { wides: 1 } }, 'wide');
  await persistDelivery({ ...ball, batRuns: 1 }, 'single');
  const board = await get(match.publicId + '/scoreboard');
  assert.equal(board.match.status, 'LIVE');
  const score = board.innings;
  assert.equal(score.totalRuns, 2);
  assert.equal(score.totalWickets, 0);
  assert.equal(score.extras.wides, 1);
  assert.equal(score.overs, '0.1');
  assert.equal(score.ballsRemaining, 119);
  assert.equal(score.currentRunRate, 12);
  assert.deepEqual([score.striker, score.nonStriker, score.bowler], ['B', 'A', 'C']);
  assert.deepEqual([score.battingTeam.code, score.bowlingTeam.code], ['AL', 'BT']);
  assert.deepEqual(board.recentDeliveries.map((d: { seq: number }) => d.seq), [1, 2]);
  assert(!('eventId' in board.recentDeliveries[0]));
  await Innings.updateOne({ _id: innings._id }, { status: 'COMPLETED' });
  await Match.updateOne({ _id: match._id }, { status: 'COMPLETED' });
  const final = await get(match.id + '/scoreboard');
  assert.equal(final.match.status, 'COMPLETED');
  assert.equal(final.innings.status, 'COMPLETED');
});

test('Redis hit skips aggregation and committed deliveries invalidate the previous key',
  { skip: !process.env.REDIS_URL }, async t => {
    const client = await Promise.race([
      connectRedis(), new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Redis unavailable')), 4000).unref();
      }),
    ]);
    const { match, ball } = await fixture();
    const path = match.id + '/scoreboard';
    const version = await matchVersion(match.id);
    assert(version);
    const key = scoreboardKey(version);
    assert.equal(await client.get(key), null);
    const first = await get(path);
    assert((await client.ttl(key)) > 0);
    const aggregate = t.mock.method(Match, 'aggregate');
    assert.deepEqual(await get(match.publicId + '/scoreboard'), first);
    assert.equal(aggregate.mock.callCount(), 0);
    await persistDelivery({ ...ball, batRuns: 4 }, 'boundary');
    assert.equal((await get(path)).innings.totalRuns, 4);
    assert.equal(aggregate.mock.callCount(), 1);
    client.destroy();
    await persistDelivery({ ...ball, batRuns: 2 }, 'double');
    assert.equal((await get(path)).innings.totalRuns, 6);
  });

test('empty history, bad cursors, malformed IDs and missing matches', async () => {
  const { match } = await fixture();
  assert.deepEqual(await get(match.id + '/balls'), { balls: [] });
  for (const value of ['-1', '1.2', '', 'NaN', '1e2', '1&since=2', '9007199254740992']) {
    await get(match.id + '/balls?since=' + value, 400);
  }
  await get('bad%20id/balls', 400);
  await get('missing/balls', 404);
  await get(new mongoose.Types.ObjectId() + '/balls', 404);
});

test('score, strike and wickets persist across reconnects and both identifiers replay the same history', async () => {
  const { match, ball } = await fixture();
  await persistDelivery({ ...ball, extras: { wides: 1 } }, 'wide');
  await persistDelivery({ ...ball, batRuns: 1 }, 'single');
  await mongoose.disconnect();
  await connectTestDatabase(dbName);
  await assert.rejects(persistDelivery(ball, 'wrong-ends'), /ends/);
  const wicket = { ...ball, striker: 'B', nonStriker: 'A', wicket: true,
    dismissalType: 'BOWLED' as const, dismissedPlayer: 'B', newBatter: 'D' };
  const saved = await persistDelivery(wicket, 'wicket');
  assert.equal(saved.seq, 3);
  const history = await get(match.publicId + '/balls');
  assert.deepEqual(Object.keys(history), ['balls']);
  assert.deepEqual(history, await get(match.id + '/balls?since=0'));
  const [wide, single, out] = history.balls;
  assert.equal(wide.isLegalDelivery, false);
  assert.equal(wide.extras.wides, 1);
  assert.equal(single.runs, 1);
  assert.equal(single.totalRuns, 1);
  assert.equal(out.ballInOver, 2);
  assert.equal(out.dismissedPlayer, 'B');
  assert.equal(out.batsman, 'B');
  assert.equal(out.nonStriker, 'A');
  assert.equal(out.bowler, 'C');
  assert.equal(out.inningsId, ball.inningsId);
  assert.equal(out.matchId, ball.matchId);
  assert(Number.isFinite(Date.parse(out.timestamp)));
  assert(!('eventId' in out || 'eventHash' in out));
  assert.deepEqual(await get(match.id + '/balls?since=1'), { balls: [single, out] });
  assert.deepEqual(await get(match.id + '/balls?since=3'), { balls: [] });
  const detail = await get(match.id);
  assert.deepEqual(detail.currentScore, { battingTeam: 'teamA', totalRuns: 2, totalWickets: 1, legalBalls: 2 });
  assert(!('lastDeliverySeq' in detail || 'scoringState' in detail.innings[0]));
  assert.equal(detail.innings[0].extras.wides, 1);
  await assert.rejects(persistDelivery({ ...ball, batRuns: -1 }, 'negative'));
  await persistDelivery({ ...ball, striker: 'D', nonStriker: 'A' }, 'next');
});

test('concurrent writers serialize, duplicate events replay once and sequences span innings', async () => {
  const { match, innings, ball } = await fixture();
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    persistDelivery({ ...ball, extras: { noBalls: 1 } }, String(i))));
  assert.deepEqual(results.map(r => r.seq).sort((a, b) => a - b), [1,2,3,4,5,6,7,8,9,10]);
  const duplicates = await Promise.all(Array.from({ length: 4 }, () => persistDelivery(ball, 'dot')));
  assert(duplicates.every(item => item.seq === 11 && item.id === duplicates[0].id));
  await assert.rejects(persistDelivery({ ...ball, batRuns: 2 }, 'dot'), /already used/);
  const score = await Innings.findById(innings.id).orFail();
  assert.equal(score.totalRuns, 10);
  assert.equal(score.legalBalls, 1);
  const second = await Innings.create({
    matchId: match.id, inningsNumber: 2, battingTeam: 'teamB', bowlingTeam: 'teamA',
  });
  await Match.updateOne({ _id: match.id }, { currentInnings: 2 });
  assert.equal((await persistDelivery({ ...ball, inningsId: second.id }, 'second')).seq, 12);
  const other = await fixture();
  await assert.rejects(persistDelivery({ ...other.ball, inningsId: second.id }, 'mismatch'));
  assert.equal((await persistDelivery(other.ball, 'dot')).seq, 1);
});

test('a rejected innings write rolls back the inserted delivery and counter', async () => {
  const { match, ball } = await fixture();
  const db = mongoose.connection.db!;
  await db.command({ collMod: Innings.collection.name, validator: { totalRuns: 0 } });
  try {
    await assert.rejects(persistDelivery({ ...ball, batRuns: 4 }, 'boundary'), { code: 121 });
    assert.equal(await Delivery.countDocuments({ matchId: match.id }), 0);
    assert.equal((await Innings.findById(ball.inningsId).orFail()).totalRuns, 0);
  } finally {
    await db.command({ collMod: Innings.collection.name, validator: {} });
  }
  assert.equal((await persistDelivery({ ...ball, batRuns: 4 }, 'boundary')).seq, 1);
});

test('replay crosses batch boundaries and initializes from historical sequences', async () => {
  const { match, ball } = await fixture();
  const rows = Array.from({ length: 520 }, (_, i) => ({
    matchId: ball.matchId, inningsId: ball.inningsId, seq: i + 1,
    batsman: 'A', nonStriker: 'B', bowler: 'C', over: 1, ballInOver: 1,
    extras: { wides: 1 }, isLegalDelivery: false, totalRuns: 1,
  }));
  await Delivery.insertMany([...rows].reverse());
  await Innings.updateOne({ _id: ball.inningsId }, { totalRuns: 520, 'extras.wides': 520 });
  assert.equal((await persistDelivery(ball, 'next')).seq, 521);
  const history = await get(match.id + '/balls');
  assert.equal(history.balls.length, 521);
  for (let i = 0; i < 521; i++) assert.equal(history.balls[i].seq, i + 1);
});
