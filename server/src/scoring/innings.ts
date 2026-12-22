import { deliveryTotal, isLegalDelivery } from './calculations.ts';
import { currentRunRate, nextBall } from './overs.ts';
import type { InningsState } from './types.ts';
import { deliveryInputSchema, inningsStateSchema, type DeliveryInput } from './validation.ts';

export function applyDelivery(state: InningsState, input: DeliveryInput) {
  const before = inningsStateSchema.parse(state);
  const ball = deliveryInputSchema.parse(input);
  if (before.matchId !== ball.matchId || before.inningsId !== ball.inningsId) {
    throw new RangeError('Delivery does not belong to this innings.');
  }
  if (before.totalWickets === 10) throw new RangeError('The batting team is all out.');

  const { striker, batRuns, extras, ...details } = ball;
  const legal = isLegalDelivery(extras);
  const totalRuns = deliveryTotal(batRuns, extras);
  const previous = before.extras;
  const innings = inningsStateSchema.parse({
    ...before,
    totalRuns: before.totalRuns + totalRuns,
    totalWickets: before.totalWickets + Number(ball.wicket),
    legalBalls: before.legalBalls + Number(legal),
    extras: {
      wides: previous.wides + extras.wides,
      noBalls: previous.noBalls + extras.noBalls,
      byes: previous.byes + extras.byes,
      legByes: previous.legByes + extras.legByes,
      penaltyRuns: previous.penaltyRuns + extras.penaltyRuns,
    },
  });
  return {
    delivery: {
      ...details, ...nextBall(before.legalBalls), batsman: striker, runs: batRuns,
      extras, totalRuns, isLegalDelivery: legal,
    },
    innings,
    runRate: currentRunRate(innings.totalRuns, innings.legalBalls),
  };
}
