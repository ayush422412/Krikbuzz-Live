import type { Client } from '../config/redis.ts';
import { logger } from '../utils/logger.ts';
import type { BallBus, CommittedBall } from './deliveryTransaction.ts';

export function publishBalls(client: Client, channel: string, bus: BallBus) {
  // Only local commits are published. Never republish a subscriber's event.
  async function publish(ball: CommittedBall) {
    if (!client.isReady) return;
    try {
      await client.withCommandOptions({ timeout: 1500, rejectInFlight: true })
        .publish(channel, JSON.stringify(ball));
    } catch {
      logger.warn({ seq: ball.seq, matchId: ball.matchId }, 'Ball publish failed');
    }
  }
  bus.on('committed', publish);
  return () => bus.off('committed', publish);
}
