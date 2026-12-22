import type { InningsState } from './types.ts';

const ballsPerOver = 6;

function checkCount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError('Expected a non-negative integer.');
  }
}

// Position of the next delivery, using the model's one-based numbering.
export function nextBall(legalBalls: number) {
  checkCount(legalBalls);
  return {
    over: Math.floor(legalBalls / ballsPerOver) + 1,
    ballInOver: (legalBalls % ballsPerOver) + 1,
  };
}

export function currentRunRate(totalRuns: number, legalBalls: number) {
  checkCount(totalRuns);
  checkCount(legalBalls);
  return legalBalls === 0 ? 0 : (totalRuns * ballsPerOver) / legalBalls;
}

export function overProgress({ legalBalls, format, maxOvers }: Pick<InningsState, 'legalBalls' | 'format' | 'maxOvers'>) {
  const limit = maxOvers ?? (format === 'T20' ? 20 : format === 'ODI' ? 50 : undefined);
  const { over, ballInOver } = nextBall(legalBalls);
  return {
    overs: `${over - 1}.${ballInOver - 1}`,
    ballsRemaining: limit === undefined ? null : Math.max(0, limit * ballsPerOver - legalBalls),
  };
}
