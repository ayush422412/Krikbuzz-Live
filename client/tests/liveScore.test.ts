import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLiveScore } from '../src/services/liveScore.ts';
import type { Delivery, Scoreboard } from '../src/services/matchApi.ts';

const extras = () => ({ wides: 0, noBalls: 0, byes: 0, legByes: 0, penaltyRuns: 0 });
function board() {
  return { match: { _id: 'match' }, recentDeliveries: [{ seq: 5 }], innings: {
    _id: 'innings', inningsNumber: 1, legalBalls: 5, totalRuns: 8, totalWickets: 0,
    overs: '0.5', ballsRemaining: 115, currentRunRate: 9.6, extras: extras(),
  } } as unknown as Scoreboard;
}
function ball(patch: Partial<Delivery> = {}) {
  return { matchId: 'match', inningsId: 'innings', seq: 6, over: 1, ballInOver: 6,
    batsman: 'A', nonStriker: 'B', bowler: 'C', runs: 1, totalRuns: 1,
    wicket: false, isLegalDelivery: true, extras: extras(), ...patch } satisfies Delivery;
}
test('live score applies legal balls, strike changes and over boundaries without a fetch', () => {
  const current = board();
  const score = { inningsNumber: 1, totalRuns: 9, totalWickets: 0, legalBalls: 6, status: 'IN_PROGRESS' as const };
  assert.equal(applyLiveScore(current, score, ball()), true);
  assert.equal(current.innings?.overs, '1.0');
  assert.equal(current.innings?.currentRunRate, 9);
  assert.equal(current.innings?.striker, 'A');
  assert.equal(current.innings?.nonStriker, 'B');
  assert.equal(current.innings?.ballsRemaining, 114);
  assert.equal(applyLiveScore(current, score, ball()), false);
});
test('illegal extras and dismissals preserve the score and batter ends', () => {
  const current = board();
  const wide = ball({ isLegalDelivery: false, runs: 0, extras: { ...extras(), wides: 1 } });
  assert.equal(applyLiveScore(current, { inningsNumber: 1, totalRuns: 9, totalWickets: 0,
    legalBalls: 5, status: 'IN_PROGRESS' }, wide), true);
  assert.equal(current.innings?.extras.wides, 1);
  assert.equal(current.innings?.ballsRemaining, 115);
  const wicket = ball({ seq: 7, runs: 0, totalRuns: 0, wicket: true, dismissedPlayer: 'A', newBatter: 'D' });
  assert.equal(applyLiveScore(current, { inningsNumber: 1, totalRuns: 9, totalWickets: 1,
    legalBalls: 6, status: 'IN_PROGRESS' }, wicket), true);
  assert.equal(current.innings?.striker, 'B');
  assert.equal(current.innings?.nonStriker, 'D');
  assert.equal(applyLiveScore(current, { inningsNumber: 2, totalRuns: 0, totalWickets: 0,
    legalBalls: 0, status: 'IN_PROGRESS' }, ball({ inningsId: 'other' })), false);
});
