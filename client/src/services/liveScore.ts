import type { Delivery, Scoreboard } from './matchApi';

export interface LiveScore {
  inningsNumber: number;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  status: 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED';
}

// Apply the committed score and delivery locally. A completed innings is
// refreshed from the server to obtain the next innings and match status.
export function applyLiveScore(board: Scoreboard, score: LiveScore, ball: Delivery) {
  const innings = board.innings;
  if (!innings || innings.inningsNumber !== score.inningsNumber || innings._id !== ball.inningsId ||
      (board.recentDeliveries.at(-1)?.seq ?? 0) !== ball.seq - 1) return false;
  let striker: string | null = ball.batsman;
  let nonStriker: string | null = ball.nonStriker ?? null;
  const running = ball.runs + ball.extras.byes + ball.extras.legByes + Math.max(0, ball.extras.wides - 1);
  if ((running % 2 === 1) !== Boolean(ball.crossedOnRunOut)) [striker, nonStriker] = [nonStriker, striker];
  if (ball.wicket) {
    if (striker === ball.dismissedPlayer) striker = ball.newBatter ?? null;
    else nonStriker = ball.newBatter ?? null;
  }
  if (ball.isLegalDelivery && score.legalBalls % 6 === 0) [striker, nonStriker] = [nonStriker, striker];
  const addedLegal = score.legalBalls - innings.legalBalls;
  for (const key of Object.keys(innings.extras) as Array<keyof typeof innings.extras>) {
    innings.extras[key] += ball.extras[key] ?? 0;
  }
  Object.assign(innings, score, {
    overs: Math.floor(score.legalBalls / 6) + '.' + score.legalBalls % 6,
    ballsRemaining: innings.ballsRemaining === null ? null : Math.max(0, innings.ballsRemaining - addedLegal),
    currentRunRate: score.legalBalls ? score.totalRuns * 6 / score.legalBalls : 0,
    striker, nonStriker, bowler: ball.bowler,
  });
  board.recentDeliveries.push(ball);
  if (board.recentDeliveries.length > 18) board.recentDeliveries.shift();
  return true;
}
