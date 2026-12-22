import { runningRuns } from './calculations.ts';
import type { ValidatedDelivery } from './validation.ts';

export function nextBatters(ball: ValidatedDelivery, overEnded: boolean, completed: boolean) {
  let striker: string | null = ball.striker;
  let nonStriker: string | null = ball.nonStriker;
  const oddRuns = runningRuns(ball.batRuns, ball.extras) % 2 === 1;

  // Crossing before a run-out changes ends without adding the unfinished run.
  if (oddRuns !== ball.crossedOnRunOut) [striker, nonStriker] = [nonStriker, striker];

  if (ball.wicket) {
    const replacement = completed ? null : ball.newBatter ?? null;
    if (striker === ball.dismissedPlayer) striker = replacement;
    else nonStriker = replacement;
  }
  if (overEnded) [striker, nonStriker] = [nonStriker, striker];
  return { striker, nonStriker };
}
