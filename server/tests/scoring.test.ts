import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ZodError } from 'zod';
import { applyDelivery } from '../src/scoring/innings.ts';
import { currentRunRate, nextBall } from '../src/scoring/overs.ts';
import { deliveryInputSchema, type DeliveryInput } from '../src/scoring/validation.ts';
import type { InningsState } from '../src/scoring/types.ts';

const ids = { matchId: 'a'.repeat(24), inningsId: 'b'.repeat(24) };
const initial: InningsState = {
  ...ids, totalRuns: 0, totalWickets: 0, legalBalls: 0,
  extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penaltyRuns: 0 },
};
const dot: DeliveryInput = {
  ...ids, striker: 'A', nonStriker: 'B', bowler: 'C', batRuns: 0,
};

test('a dot and a boundary advance the score without mutating the input', () => {
  const start = structuredClone(initial);
  const first = applyDelivery(start, dot);
  const second = applyDelivery(first.innings, { ...dot, batRuns: 4 });
  assert.deepEqual(start, initial);
  assert.equal(first.delivery.ballInOver, 1);
  assert.equal(second.delivery.ballInOver, 2);
  assert.equal(second.innings.totalRuns, 4);
  assert.equal(second.innings.legalBalls, 2);
  assert.equal(second.runRate, 12);
});

test('illegal deliveries repeat the sixth position until the over is complete', () => {
  const wide = applyDelivery({ ...initial, legalBalls: 5 }, { ...dot, extras: { wides: 2 } });
  const noBall = applyDelivery(wide.innings, { ...dot, batRuns: 4, extras: { noBalls: 1 } });
  const legal = applyDelivery(noBall.innings, dot);
  for (const result of [wide, noBall, legal]) {
    assert.equal(result.delivery.over, 1);
    assert.equal(result.delivery.ballInOver, 6);
  }
  assert.equal(wide.delivery.isLegalDelivery, false);
  assert.equal(noBall.delivery.totalRuns, 5);
  assert.equal(noBall.innings.legalBalls, 5);
  assert.equal(legal.innings.legalBalls, 6);
  assert.equal(legal.innings.totalRuns, 7);
  assert.equal(legal.runRate, 7);
  assert.deepEqual(nextBall(legal.innings.legalBalls), { over: 2, ballInOver: 1 });
});

test('byes, leg-byes and penalties accumulate separately from bat runs', () => {
  const first = applyDelivery(initial, { ...dot, extras: { noBalls: 1, legByes: 2 } });
  assert.equal(first.runRate, 0);
  const second = applyDelivery(first.innings, { ...dot, extras: { byes: 3, penaltyRuns: 5 } });
  const third = applyDelivery(second.innings, { ...dot, extras: { legByes: 1 } });
  assert.equal(third.innings.legalBalls, 2);
  assert.equal(third.innings.totalRuns, 12);
  assert.deepEqual(third.innings.extras, { wides: 0, noBalls: 1, byes: 3, legByes: 3, penaltyRuns: 5 });
});

test('a run-out on a no-ball counts a wicket without consuming a legal ball', () => {
  const result = applyDelivery(initial, {
    ...dot, wicket: true, dismissedPlayer: 'B', dismissalType: 'RUN_OUT',
    extras: { noBalls: 1 }, isLegalDelivery: false,
  });
  assert.equal(result.innings.totalWickets, 1);
  assert.equal(result.innings.legalBalls, 0);
});

test('run rate uses actual balls rather than decimal over notation', () => {
  assert.equal(currentRunRate(14, 7), 12);
  assert.equal(currentRunRate(0, 0), 0);
  assert.throws(() => nextBall(-1), RangeError);
  assert.throws(() => currentRunRate(1, 0.5), RangeError);
});

test('malformed deliveries, conflicting extras and inconsistent wickets are rejected', () => {
  for (const patch of [
    { matchId: 'bad' }, { inningsId: '' }, { striker: ' ' }, { nonStriker: 'A' },
    { batRuns: -1 }, { batRuns: 0.5 }, { extras: { wides: -1 } }, { extras: { other: 1 } },
    { batRuns: 1, extras: { byes: 1 } }, { extras: { noBalls: 1, wides: 1 } },
    { isLegalDelivery: false }, { extras: { wides: 1 }, isLegalDelivery: true },
    { wicket: true }, { dismissedPlayer: 'A' }, { totalRuns: 5 },
    { wicket: true, dismissalType: 'LBW', dismissedPlayer: 'B' },
    { wicket: true, dismissalType: 'CAUGHT', dismissedPlayer: 'A', extras: { noBalls: 1 } },
  ]) {
    assert.equal(deliveryInputSchema.safeParse({ ...dot, ...patch }).success, false);
  }
});

test('wrong innings, all-out states and unsafe totals are rejected', () => {
  assert.throws(() => applyDelivery(initial, { ...dot, inningsId: ids.matchId }), RangeError);
  assert.throws(() => applyDelivery({ ...initial, totalWickets: 10 }, dot), RangeError);
  assert.throws(() => applyDelivery({ ...initial, legalBalls: -1 }, dot), ZodError);
  assert.throws(() => applyDelivery({ ...initial, totalRuns: Number.MAX_SAFE_INTEGER },
    { ...dot, batRuns: 1 }), ZodError);
});
