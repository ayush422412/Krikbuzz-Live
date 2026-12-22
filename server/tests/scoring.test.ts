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
  const swapped = { ...dot, striker: 'B', nonStriker: 'A' };
  const noBall = applyDelivery(wide.innings, { ...swapped, batRuns: 4, extras: { noBalls: 1 } });
  const legal = applyDelivery(noBall.innings, swapped);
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
  const third = applyDelivery(second.innings, { ...dot, striker: 'B', nonStriker: 'A', extras: { legByes: 1 } });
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

test('singles and threes exchange ends, even scores and boundaries keep strike', () => {
  for (const batRuns of [0, 1, 2, 3, 4, 6]) {
    const { innings, runRate } = applyDelivery(initial, { ...dot, batRuns });
    assert.equal(innings.totalRuns, batRuns);
    assert.equal(innings.striker, batRuns % 2 ? 'B' : 'A');
    assert.equal(innings.nonStriker, batRuns % 2 ? 'A' : 'B');
    assert.equal(innings.overs, '0.1');
    assert.equal(runRate, batRuns * 6);
  }
});

test('only runs between ends affect strike on extras', () => {
  const cases: [DeliveryInput['extras'], number, number, string][] = [
    [{ wides: 1 }, 0, 0, 'A'],
    [{ wides: 2 }, 0, 0, 'B'],
    [{ wides: 5 }, 0, 0, 'A'],
    [{ noBalls: 1 }, 1, 0, 'B'],
    [{ noBalls: 1, byes: 1 }, 0, 0, 'B'],
    [{ noBalls: 1, legByes: 2 }, 0, 0, 'A'],
    [{ byes: 1 }, 0, 1, 'B'],
    [{ legByes: 1 }, 0, 1, 'B'],
    [{ penaltyRuns: 5 }, 0, 1, 'A'],
    [{ penaltyRuns: 5 }, 1, 1, 'B'],
  ];
  for (const [extras, batRuns, legalBalls, striker] of cases) {
    const { innings } = applyDelivery(initial, { ...dot, extras, batRuns });
    assert.equal(innings.striker, striker);
    assert.equal(innings.legalBalls, legalBalls);
    assert.equal(innings.totalRuns, batRuns + Object.values(extras ?? {}).reduce((a, b) => a + b, 0));
  }
});

const wicket = { ...dot, wicket: true, dismissedPlayer: 'A', newBatter: 'D' };

test('bowler dismissals replace the striker and credit exactly one wicket', () => {
  for (const dismissalType of ['BOWLED', 'CAUGHT', 'LBW', 'STUMPED', 'HIT_WICKET'] as const) {
    const ball = { ...wicket, dismissalType };
    const result = applyDelivery(initial, ball);
    assert.equal(result.innings.totalWickets, 1);
    assert.equal(result.bowlerWicket, true);
    assert.equal(result.innings.striker, 'D');
    assert.equal(result.innings.nonStriker, 'B');
    assert.equal(result.delivery.dismissedPlayer, 'A');
    assert.throws(() => applyDelivery(initial, { ...ball, extras: { noBalls: 1 } }), ZodError);
    assert.throws(() => applyDelivery(initial, { ...ball, batRuns: 1 }), ZodError);
    assert.throws(() => applyDelivery(initial, { ...ball, dismissedPlayer: 'B' }), ZodError);
  }
});

test('a wide allows stumping and hit wicket without completing the over', () => {
  for (const dismissalType of ['STUMPED', 'HIT_WICKET'] as const) {
    const result = applyDelivery({ ...initial, legalBalls: 5 }, { ...wicket, dismissalType, extras: { wides: 1 } });
    assert.equal(result.innings.totalRuns, 1);
    assert.equal(result.innings.striker, 'D');
    assert.equal(result.bowlerWicket, true);
    assert.equal(result.overEnded, false);
    assert.equal(result.innings.overs, '0.5');
  }
  assert.throws(() => applyDelivery(initial, { ...wicket, dismissalType: 'CAUGHT', extras: { wides: 1 } }), ZodError);
});

test('run-outs credit completed runs and distinguish crossing during the unfinished run', () => {
  const ball = { ...wicket, dismissalType: 'RUN_OUT', batRuns: 1 } as const;
  const result = applyDelivery(initial, ball);
  assert.equal(result.bowlerWicket, false);
  assert.equal(result.innings.totalRuns, 1);
  assert.equal(result.innings.striker, 'B');
  assert.equal(result.innings.nonStriker, 'D');
  const crossed = applyDelivery(initial, { ...ball, crossedOnRunOut: true });
  assert.equal(crossed.innings.totalRuns, 1);
  assert.equal(crossed.innings.striker, 'D');
  assert.equal(crossed.innings.nonStriker, 'B');
  const other = applyDelivery(initial, { ...ball, dismissedPlayer: 'B', extras: { noBalls: 1 } });
  assert.equal(other.innings.striker, 'D');
  assert.equal(other.innings.nonStriker, 'A');
  assert.equal(other.innings.totalRuns, 2);
  assert.equal(other.innings.legalBalls, 0);
  assert.equal(other.bowlerWicket, false);
});

test('end of over swaps ends after running or replacing a batter', () => {
  const state = { ...initial, legalBalls: 5, format: 'T20' } as const;
  const single = applyDelivery(state, { ...dot, batRuns: 1 });
  assert.equal(single.innings.striker, 'A');
  assert.equal(single.overEnded, true);
  assert.equal(single.innings.overs, '1.0');
  assert.equal(single.innings.ballsRemaining, 114);
  const caught = applyDelivery(state, { ...wicket, dismissalType: 'CAUGHT' });
  assert.equal(caught.innings.striker, 'B');
  assert.equal(caught.innings.nonStriker, 'D');
});

test('a vacant end accepts a new batter but rejects a dismissed player', () => {
  const { innings } = applyDelivery(initial, { ...wicket, newBatter: undefined, dismissalType: 'LBW' });
  assert.equal(innings.striker, null);
  assert.throws(() => applyDelivery(innings, dot), RangeError);
  const next = applyDelivery(innings, { ...dot, striker: 'D' });
  assert.equal(next.innings.striker, 'D');
  assert.throws(() => applyDelivery(next.innings, { ...dot, striker: 'B', nonStriker: 'D' }), RangeError);
});

test('limits, all out and successful chases close the innings', () => {
  const state = { ...initial, legalBalls: 5, maxOvers: 1 };
  const wide = applyDelivery(state, { ...dot, extras: { wides: 1 } });
  assert.equal(wide.innings.status, 'IN_PROGRESS');
  assert.equal(wide.innings.ballsRemaining, 1);
  const last = applyDelivery(wide.innings, dot);
  assert.equal(last.innings.ballsRemaining, 0);
  const allOut = applyDelivery({ ...initial, totalWickets: 9 }, { ...wicket, dismissalType: 'BOWLED' });
  assert.equal(allOut.innings.striker, null);
  const chase = applyDelivery({ ...initial, target: 1 }, { ...dot, extras: { noBalls: 1 } });
  assert.equal(chase.innings.legalBalls, 0);
  const odi = applyDelivery({ ...initial, format: 'ODI', legalBalls: 299 }, dot);
  const t20 = applyDelivery({ ...initial, format: 'T20', legalBalls: 119 }, dot);
  for (const { innings } of [last, allOut, chase, odi, t20]) {
    assert.equal(innings.status, 'COMPLETED');
    assert.throws(() => applyDelivery(innings, dot), RangeError);
  }
  assert.equal(applyDelivery({ ...initial, format: 'TEST' }, dot).innings.ballsRemaining, null);
});

test('a winning boundary counts in full but no play follows the winning run', () => {
  const chase = { ...initial, target: 1 };
  const six = applyDelivery(chase, { ...dot, batRuns: 6 });
  assert.equal(six.innings.totalRuns, 6);
  assert.equal(six.innings.status, 'COMPLETED');
  assert.throws(() => applyDelivery(chase, { ...dot, batRuns: 4, extras: { noBalls: 1 } }), RangeError);
  assert.throws(() => applyDelivery(chase, { ...wicket, dismissalType: 'STUMPED', extras: { wides: 1 } }), RangeError);
  assert.throws(() => applyDelivery(chase, { ...wicket, dismissalType: 'RUN_OUT', batRuns: 1 }), RangeError);
});
