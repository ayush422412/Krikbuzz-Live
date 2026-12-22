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
