import { buckets, type PredictionData } from '../models/Prediction.ts';
import * as repository from '../repositories/predictionRepository.ts';
import { logger } from '../utils/logger.ts';
import { invalidateRankings } from './leaderboardCache.ts';
import { deliveryEvents, type CommittedBall } from './deliveryTransaction.ts';

type Bucket = PredictionData['bucket'];

export function runBucket(totalRuns: number): Bucket {
  return totalRuns <= 5 ? '0-5' : totalRuns <= 10 ? '6-10' : '11+';
}

export function pointsFor(predicted: Bucket, actual: Bucket) {
  const distance = Math.abs(buckets.indexOf(predicted) - buckets.indexOf(actual));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

// The final ball and pending result commit together. A crash between updates
// leaves the result pending, so another worker can finish the remaining picks.
export async function scorePendingOvers() {
  for (const result of await repository.pendingOvers()) {
    try {
      const total = await repository.overTotal(result.inningsId, result.over);
      const actual = runBucket(total);
      for (const bucket of buckets) {
        await repository.award(result, bucket, pointsFor(bucket, actual));
      }
      await repository.finishResult(result._id, total, actual);
      await invalidateRankings(result.matchId);
    } catch (error) {
      logger.warn({ resultId: result._id, type: error instanceof Error ? error.name : 'Unknown' },
        'Over scoring deferred');
      await repository.deferResult(result._id);
    }
  }
}

export function startPredictionScoring() {
  let active: Promise<void> | undefined;
  function poll() {
    if (active) return;
    active = scorePendingOvers()
      .catch(() => logger.warn('Prediction scoring unavailable, retrying'))
      .finally(() => { active = undefined; });
  }
  function committed({ innings, delivery }: CommittedBall) {
    if (innings.status === 'COMPLETED' || (delivery.isLegalDelivery && innings.legalBalls % 6 === 0)) poll();
  }
  deliveryEvents.on('committed', committed);
  const timer = setInterval(poll, 15000);
  poll();
  return {
    async stop() {
      clearInterval(timer);
      deliveryEvents.off('committed', committed);
      await active;
    },
  };
}
