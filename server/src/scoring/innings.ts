import { creditsBowler, deliveryTotal, isLegalDelivery } from './calculations.ts';
import { currentRunRate, nextBall, overProgress } from './overs.ts';
import { nextBatters } from './strike.ts';
import type { InningsState } from './types.ts';
import { deliveryInputSchema, inningsStateSchema, type DeliveryInput, type ValidatedDelivery } from './validation.ts';

function isComplete(state: InningsState) {
  return state.status === 'COMPLETED' || state.totalWickets === 10 ||
    overProgress(state).ballsRemaining === 0 ||
    (state.target !== undefined && state.totalRuns >= state.target);
}

export function applyDelivery(state: InningsState, input: DeliveryInput) {
  return applyValidatedDelivery(state, deliveryInputSchema.parse(input));
}

export function applyValidatedDelivery(state: InningsState, ball: ValidatedDelivery) {
  const before = inningsStateSchema.parse(state);
  if (before.matchId !== ball.matchId || before.inningsId !== ball.inningsId) {
    throw new RangeError('Delivery does not belong to this innings.');
  }
  if (isComplete(before)) throw new RangeError('The innings is complete.');
  if ((before.striker && before.striker !== ball.striker) ||
      (before.nonStriker && before.nonStriker !== ball.nonStriker)) {
    throw new RangeError('Batters do not match the current ends.');
  }
  if ([ball.striker, ball.nonStriker, ball.newBatter].some(
    player => player && before.dismissedBatters.includes(player),
  )) throw new RangeError('A dismissed batter cannot return.');

  const { striker, batRuns, extras } = ball;
  const legal = isLegalDelivery(extras);
  const totalRuns = deliveryTotal(batRuns, extras);
  if (before.target !== undefined) {
    const needed = before.target - before.totalRuns;
    // The automatic wide/no-ball award can end the chase before any further play.
    if (!legal && needed === 1 && totalRuns > 1 + extras.penaltyRuns) {
      throw new RangeError('The automatic extra already won the match.');
    }
    if (ball.wicket && totalRuns - extras.penaltyRuns >= needed) {
      throw new RangeError('A dismissal cannot follow the winning run.');
    }
  }
  const previous = before.extras;
  const score = inningsStateSchema.parse({
    ...before,
    totalRuns: before.totalRuns + totalRuns,
    totalWickets: before.totalWickets + Number(ball.wicket),
    legalBalls: before.legalBalls + Number(legal),
    dismissedBatters: ball.dismissedPlayer
      ? [...before.dismissedBatters, ball.dismissedPlayer]
      : before.dismissedBatters,
    extras: {
      wides: previous.wides + extras.wides,
      noBalls: previous.noBalls + extras.noBalls,
      byes: previous.byes + extras.byes,
      legByes: previous.legByes + extras.legByes,
      penaltyRuns: previous.penaltyRuns + extras.penaltyRuns,
    },
  });
  const completed = isComplete(score);
  const position = nextBall(before.legalBalls);
  const overEnded = legal && nextBall(score.legalBalls).over !== position.over;
  const innings = {
    ...score,
    ...nextBatters(ball, overEnded, completed),
    ...overProgress(score),
    status: completed ? 'COMPLETED' : 'IN_PROGRESS',
  } satisfies InningsState & ReturnType<typeof overProgress>;
  return {
    delivery: {
      matchId: ball.matchId, inningsId: ball.inningsId, ...position,
      batsman: striker, nonStriker: ball.nonStriker, bowler: ball.bowler,
      runs: batRuns, extras, totalRuns, isLegalDelivery: legal,
      wicket: ball.wicket, dismissalType: ball.dismissalType, dismissedPlayer: ball.dismissedPlayer,
    },
    bowlerWicket: creditsBowler(ball.dismissalType),
    overEnded,
    innings,
    runRate: currentRunRate(innings.totalRuns, innings.legalBalls),
  };
}
