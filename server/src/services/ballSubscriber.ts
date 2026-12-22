import { z } from 'zod';
import { dismissals } from '../scoring/types.ts';
import type { LiveServer } from '../sockets/index.ts';
import { logger } from '../utils/logger.ts';
import type { BallBus, CommittedBall } from './deliveryTransaction.ts';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const count = z.int().nonnegative();
const packet = z.object({
  type: z.literal('ball'), seq: z.int().positive(), matchId: id, inningsId: id,
  innings: z.object({
    inningsNumber: z.int().positive(), totalRuns: count, totalWickets: count,
    legalBalls: count, status: z.enum(['UPCOMING', 'IN_PROGRESS', 'COMPLETED']),
  }),
  delivery: z.object({
    _id: id, timestamp: z.iso.datetime(), over: count, ballInOver: count,
    batsman: z.string(), nonStriker: z.string(), bowler: z.string(), runs: count,
    extras: z.object({ wides: count, noBalls: count, byes: count, legByes: count, penaltyRuns: count }),
    totalRuns: count, wicket: z.boolean(), isLegalDelivery: z.boolean(),
    dismissalType: z.enum(dismissals).optional(), dismissedPlayer: z.string().optional(),
    newBatter: z.string().optional(), crossedOnRunOut: z.boolean().optional(),
  }),
});

export function subscribeBalls(io: LiveServer, bus: BallBus) {
  function receive(message: CommittedBall) {
    const ball = packet.safeParse(message);
    if (ball.success) bus.emit('received', ball.data);
    else logger.warn('Invalid ball notification');
  }
  io.on('match:committed', receive);
  return () => io.off('match:committed', receive);
}
