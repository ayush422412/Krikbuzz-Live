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
import { demoConfig } from '../src/simulator/demoConfig.ts';
import { reportViewers } from '../src/simulator/coordination.ts';
import { runTick } from '../src/simulator/tick.ts';
import { demoMatches } from '../src/services/matchService.ts';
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

test('Demo configuration rejects unsafe intervals and invalid flags', () => {
  assert.deepEqual(demoConfig({}), { always: false, intervalMs: 2800, idleMs: 60000 });
  assert.throws(() => demoConfig({ DEMO_ALWAYS_RUNNING: 'yes' }));
  assert.throws(() => demoConfig({ DEMO_IDLE_TIMEOUT_MS: '0' }));
  assert.throws(() => demoConfig({ DEMO_DELIVERY_INTERVAL_MS: '4500' }));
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

test('two workers share one demo, release on stop and resume after reconnect', async t => {
  const original = process.env.DEMO_ALWAYS_RUNNING;
  process.env.DEMO_ALWAYS_RUNNING = 'true';
  t.after(() => {
    if (original === undefined) delete process.env.DEMO_ALWAYS_RUNNING;
    else process.env.DEMO_ALWAYS_RUNNING = original;
  });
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

  // Restart with a finished demo. Both workers must adopt the same successor.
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
    const second = await Match.findOne({ publicId: 'demo', status: 'LIVE' }).orFail();
    assert.notEqual(String(second._id), String(innings.matchId));
    await waitForBalls(1, second._id);
    assert.equal(await Match.countDocuments({ publicId: /^demo-/ }), 1);
    assert(await Delivery.exists({ matchId: second._id, seq: 1 }));
    // Finish while both workers are running. The successor needs a fresh history.
    await Match.updateOne({ _id: second._id }, { status: 'COMPLETED' });
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && !await Match.exists({ publicId: 'demo', status: 'LIVE' })) {
      await delay(100);
    }
    const third = await Match.findOne({ publicId: 'demo', status: 'LIVE' }).orFail();
    await waitForBalls(1, third._id);
    assert(await Delivery.exists({ matchId: third._id, seq: 1 }));
    assert.deepEqual((await demoMatches()).matches.map(m => m.publicId), ['demo', 'demo-0000000002', 'demo-0000000001']);
    assert.equal(await Match.countDocuments({ title: extra.title }), 1);
    assert.equal(await Delivery.countDocuments({ matchId: innings.matchId }), 4);
    await Match.updateOne({ _id: third._id }, { status: 'COMPLETED' });
    const limit = Date.now() + 8000;
    while (Date.now() < limit && await Match.exists({ _id: innings.matchId })) await delay(100);
    assert.deepEqual((await demoMatches()).matches.map(m => m.publicId), ['demo', 'demo-0000000003', 'demo-0000000002']);
    assert.equal(await Delivery.countDocuments({ matchId: innings.matchId }), 0);
    assert.equal(await Innings.countDocuments({ matchId: innings.matchId }), 0);
    assert(await Delivery.exists({ matchId: extra._id }));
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

test('lost viewer lease stops claims and an expired idle deadline fences an in-flight delivery', async () => {
  const { _id } = await Match.create({
    title: 'Lease test', teamA: { code: 'AA', name: 'Alpha' }, teamB: { code: 'BB', name: 'Beta' },
    format: 'T20', venue: 'Ground', startTime: new Date(),
  });
  await scheduleMatch(_id, demoConfig({}));
  await reportViewers(_id, 'node1', 2, 300000);
  await jobs().updateOne({ _id }, { $set: { dueAt: new Date(0), leaseUntil: new Date(0) } });
  const lease = await claimDueMatch(_id, 'worker');
  assert(lease);
  await jobs().updateOne({ _id }, { $set: { activeUntil: new Date(0), 'viewers.0.expires': new Date(0) } });
  const before = await Delivery.countDocuments({ matchId: _id });
  await assert.rejects(runTick(lease), /lease lost/);
  assert.equal(await Delivery.countDocuments({ matchId: _id }), before);
  assert.equal(await claimDueMatch(_id, 'worker'), null);
  await reportViewers(_id, 'node2', 1, 300000);
  assert.deepEqual((await jobs().findOne({ _id }))?.viewers.map((v: { node: string }) => v.node), ['node2']);
});

test('tick scheduling keeps cadence after a short delay and resets after an outage', async () => {
  const match = await Match.create({
    title: 'Cadence test', teamA: { code: 'AA', name: 'Alpha' }, teamB: { code: 'BB', name: 'Beta' },
    format: 'T20', venue: 'Test', startTime: new Date(),
  });
  await scheduleMatch(match._id, { always: true, idleMs: 60000, intervalMs: 2800 });
  const due = new Date(Date.now() - 100);
  await jobs().updateOne({ _id: match._id }, { $set: { dueAt: due } });
  const lease = await claimDueMatch(match._id, 'cadence');
  assert(lease);
  await runTick(lease);
  const next = await jobs().findOne({ _id: match._id });
  assert.equal(next?.dueAt.getTime(), due.getTime() + 2800);
  await jobs().updateOne({ _id: match._id }, { $set: { dueAt: new Date(0) } });
  const resumed = await claimDueMatch(match._id, 'cadence');
  assert(resumed);
  const before = Date.now();
  await runTick(resumed);
  const after = await jobs().findOne({ _id: match._id });
  assert(after && after.dueAt.getTime() >= before + 2800);
  await releaseOwnership('cadence');
});
