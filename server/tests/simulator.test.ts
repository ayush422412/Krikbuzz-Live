import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';
import Match from '../src/models/Match.ts';
import Innings from '../src/models/Innings.ts';
import Delivery from '../src/models/Delivery.ts';
import { deliveryInputSchema } from '../src/scoring/validation.ts';
import { generateDelivery } from '../src/simulator/generator.ts';
import { claimDueMatch, releaseOwnership, scheduleMatch } from '../src/simulator/coordination.ts';
import { startSimulator } from '../src/simulator/lifecycle.ts';
import { runTick } from '../src/simulator/tick.ts';
import { connectTestDatabase } from './database.ts';

const dbName = 'simulator_test_' + randomUUID();
const jobs = () => mongoose.connection.db!.collection('match_simulations');

before(async () => {
  await connectTestDatabase(dbName);
  await Promise.all([Match.init(), Innings.init(), Delivery.init()]);
});

after(async () => {
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('repeatable valid deliveries include all outcomes and change bowlers after six legal balls', () => {
  const state = {
    matchId: 'a'.repeat(24), inningsId: 'b'.repeat(24), sequence: 1, legalBalls: 0,
    totalRuns: 0, totalWickets: 0, battingTeam: 'teamA', bowlingTeam: 'teamB', freeHit: false,
  } as const;
  const outcomes = new Set<string>();
  for (let sequence = 1; sequence <= 2000; sequence++) {
    const input = generateDelivery({ ...state, sequence });
    const ball = deliveryInputSchema.parse(input);
    outcomes.add(ball.dismissalType ?? Object.keys(input.extras ?? {})[0] ?? String(ball.batRuns));
    if (ball.wicket) {
      const free = generateDelivery({ ...state, sequence, freeHit: true });
      assert(!free.wicket || free.dismissalType === 'RUN_OUT');
    }
  }
  for (const kind of ['0', '1', '2', '3', '4', '6', 'wides', 'noBalls', 'byes', 'legByes', 'CAUGHT', 'RUN_OUT']) {
    assert(outcomes.has(kind), kind);
  }
  const first = generateDelivery(state);
  assert.deepEqual(first, generateDelivery(state));
  assert.equal(first.bowler, generateDelivery({ ...state, legalBalls: 5 }).bowler);
  assert.notEqual(first.bowler, generateDelivery({ ...state, legalBalls: 6 }).bowler);
});

async function waitForBalls(count: number, matchId?: mongoose.Types.ObjectId) {
  const deadline = Date.now() + 8500;
  while (Date.now() < deadline) {
    if (await Delivery.countDocuments(matchId ? { matchId } : {}) >= count) return;
    await delay(60);
  }
  assert.fail('Simulator did not persist the expected deliveries');
}

test('two workers share one demo, release on stop and resume after reconnect', async () => {
  const a = startSimulator();
  const b = startSimulator();
  try {
    await waitForBalls(3);
    assert.equal(await Match.countDocuments({ publicId: 'demo' }), 1);
    assert.equal(await jobs().countDocuments(), 1);
    const rows = await Delivery.find().sort({ seq: 1 });
    assert.deepEqual(rows.map(row => row.seq), [1, 2, 3]);
    for (const index of [1, 2]) {
      const elapsed = rows[index].timestamp.getTime() - rows[index - 1].timestamp.getTime();
      assert(elapsed >= 1500 && elapsed <= 3000, String(elapsed));
    }
  } finally {
    await Promise.all([a.stop(), b.stop()]);
  }
  assert.equal((await jobs().findOne())?.owner, null);
  await mongoose.disconnect();
  await connectTestDatabase(dbName);
  const resumed = startSimulator();
  try {
    await waitForBalls(4);
  } finally {
    await resumed.stop();
  }
  const balls = await Delivery.find().sort({ seq: 1 });
  assert.deepEqual(balls.map(row => row.seq), [1, 2, 3, 4]);
  const innings = await Innings.findOne().orFail();
  assert.equal(innings.totalRuns, balls.reduce((sum, d) => sum + d.totalRuns, 0));
  assert.equal(innings.totalWickets, balls.filter(d => d.wicket).length);
  assert.equal(innings.legalBalls, balls.filter(d => d.isLegalDelivery).length);

  // A completed permanent demo is never re-seeded or reset on boot.
  await Match.updateOne({ publicId: 'demo' }, { status: 'COMPLETED' });
  const completed = startSimulator();
  const peer = startSimulator();
  try {
    const extra = await Match.create({
      title: 'Another match', format: 'T20', venue: 'Ground', startTime: new Date(),
      teamA: { name: 'Alpha', code: 'AL' }, teamB: { name: 'Beta', code: 'BT' },
    });
    await scheduleMatch(extra._id);
    await waitForBalls(1, extra._id);
    await waitForBalls(6);
    const second = await Match.findOne({ publicId: 'demo-0000000002' }).orFail();
    await waitForBalls(1, second._id);
    assert.equal(await Match.countDocuments({ publicId: /^demo-/ }), 1);
    assert(await Delivery.exists({ matchId: second._id, seq: 1 }));
    // Finish while both workers are running. The successor needs a fresh history.
    await Match.updateOne({ _id: second._id }, { status: 'COMPLETED' });
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && !await Match.exists({ publicId: 'demo-0000000003', status: 'LIVE' })) {
      await delay(100);
    }
    const third = await Match.findOne({ publicId: 'demo-0000000003', status: 'LIVE' }).orFail();
    assert(await Delivery.exists({ matchId: third._id, seq: 1 }));
    assert.equal(await Match.countDocuments({ publicId: /^demo-/, status: 'LIVE' }), 1);
    assert.equal(await Match.countDocuments({ title: extra.title }), 1);
    assert.equal(await Delivery.countDocuments({ matchId: innings.matchId }), 4);
    assert.equal(await Match.countDocuments({ publicId: 'demo' }), 1);
  } finally {
    await Promise.all([completed.stop(), peer.stop()]);
  }
});

test('lease loss aborts scoring and a new owner can finish both innings exactly once', async () => {
  const match = await Match.create({
    title: 'Short game', teamA: { code: 'AA', name: 'Alpha' }, teamB: { code: 'BB', name: 'Beta' },
    format: 'T20', venue: 'Test', startTime: new Date(),
  });
  const filter = { _id: match._id };
  await scheduleMatch(match._id);
  const stale = await claimDueMatch(match._id, 'old');
  assert(stale);
  assert.equal(await claimDueMatch(match._id, 'new'), null);
  await jobs().updateOne(filter, { $set: { leaseUntil: new Date(0) } });
  const next = await claimDueMatch(match._id, 'new');
  assert(next);
  await assert.rejects(runTick(stale), /lease lost/);
  assert.equal(await Delivery.countDocuments({ matchId: match.id }), 0);
  await releaseOwnership('old');
  assert.equal((await jobs().findOne(filter))?.owner, 'new');
  await runTick(next);
  await assert.rejects(runTick(next), /lease lost/);
  assert.equal(await Delivery.countDocuments({ matchId: match.id }), 1);

  // Compress only the timer and over limit. All deliveries use the real transaction.
  for (let i = 0; i < 40; i++) {
    await Innings.updateMany({ matchId: match.id }, { $set: { 'scoringState.maxOvers': 1 } });
    await jobs().updateOne(filter, { $set: { dueAt: new Date(0) } });
    const lease = await claimDueMatch(match._id, 'new');
    assert(lease);
    if (await runTick(lease) === 'completed') break;
  }
  assert.equal((await Match.findById(match.id).orFail()).status, 'COMPLETED');
  const innings = await Innings.find({ matchId: match.id }).select('+scoringState').sort({ inningsNumber: 1 });
  assert.equal(innings.length, 2);
  assert(innings.every(i => i.status === 'COMPLETED'));
  assert.equal(innings[1].scoringState?.target, innings[0].totalRuns + 1);
  assert.equal(await claimDueMatch(match._id, 'new'), null);
  const rows = await Delivery.find({ matchId: match.id }).sort({ seq: 1 });
  assert(rows.every((d, index) => d.seq === index + 1));
  for (const frame of innings) {
    const frameBalls = rows.filter(d => d.inningsId.equals(frame._id));
    assert.equal(frame.totalRuns, frameBalls.reduce((sum, d) => sum + d.totalRuns, 0));
  }
});
