import { EventEmitter } from 'node:events';
import type { ClientSession, Types } from 'mongoose';
import type { DeliveryData } from '../models/Delivery.ts';
import type { InningsData } from '../models/Innings.ts';
import { transaction } from '../repositories/deliveryRepository.ts';
import { logger } from '../utils/logger.ts';

export interface CommittedBall {
  type: 'ball';
  seq: number;
  matchId: string;
  inningsId: string;
  innings: Pick<InningsData, 'inningsNumber' | 'totalRuns' | 'totalWickets' | 'legalBalls' | 'status'>;
  delivery: Omit<DeliveryData, 'eventId' | 'eventHash' | 'matchId' | 'inningsId' | 'seq' | 'timestamp'>
    & { _id: string; timestamp: string };
}

export function ballPayload(
  saved: DeliveryData & { _id: Types.ObjectId }, score: CommittedBall['innings'],
): CommittedBall {
  const { _id, matchId, inningsId, timestamp, eventId, eventHash, seq, ...details } = saved;
  return {
    type: 'ball', seq, matchId: matchId.toString(), inningsId: inningsId.toString(),
    delivery: { ...details, _id: _id.toString(), timestamp: timestamp.toISOString() },
    innings: {
      inningsNumber: score.inningsNumber, totalRuns: score.totalRuns,
      totalWickets: score.totalWickets, legalBalls: score.legalBalls, status: score.status,
    },
  };
}

export interface DeliveryTransaction {
  session: ClientSession;
  balls: CommittedBall[];
}

export class BallBus extends EventEmitter<{
  committed: [CommittedBall];
  received: [CommittedBall];
  resync: [];
}> {}
export const deliveryEvents = new BallBus();
const pending = new Map<string, Promise<void>>();

// MongoDB orders writes. Keep local commit notifications in that same order even
// if concurrent callers would otherwise receive their commit replies out of order.
export async function deliveryTransaction<T>(
  matchId: string, work: (tx: DeliveryTransaction) => Promise<T>,
) {
  const key = matchId.toLowerCase();
  const previous = pending.get(key);
  let release!: () => void;
  const current = new Promise<void>(resolve => { release = resolve; });
  pending.set(key, current);
  try {
    await previous;
    const { result, balls } = await transaction(async session => {
      // MongoDB can retry this callback. Only the committed attempt escapes.
      const tx: DeliveryTransaction = { session, balls: [] };
      return { result: await work(tx), balls: tx.balls };
    });
    for (const ball of balls) {
      try {
        deliveryEvents.emit('committed', ball);
      } catch {
        logger.warn({ matchId, seq: ball.seq }, 'Committed ball notification failed');
      }
    }
    return result;
  } finally {
    release();
    if (pending.get(key) === current) pending.delete(key);
  }
}
