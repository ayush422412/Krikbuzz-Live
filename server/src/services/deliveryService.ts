import { createHash } from 'node:crypto';
import { ballPayload, deliveryTransaction, type DeliveryTransaction } from './deliveryTransaction.ts';
import { z } from 'zod';
import { matchIdentifier } from '../validators/matchValidator.ts';
import * as repository from '../repositories/deliveryRepository.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { queueOver } from '../repositories/predictionRepository.ts';
import { recordPending } from '../repositories/commentaryRepository.ts';
import InningsSummary from '../models/InningsSummary.ts';
import WicketAlert from '../models/WicketAlert.ts';
import { applyValidatedDelivery } from '../scoring/innings.ts';
import { deliveryInputSchema, type DeliveryInput } from '../scoring/validation.ts';
import { isLegalDelivery } from '../scoring/calculations.ts';

// Callers must reuse the same event ID on retry, including after a lost response.
export async function persistDelivery(input: DeliveryInput, eventId: string, transaction?: DeliveryTransaction) {
  const ball = deliveryInputSchema.parse(input);
  const key = z.string().trim().min(1).max(128).parse(eventId);
  const eventHash = createHash('sha256').update(JSON.stringify({
    ...ball, isLegalDelivery: isLegalDelivery(ball.extras),
  })).digest('hex');

  async function write({ session, balls }: DeliveryTransaction) {
    const existing = await repository.findEvent(ball.matchId, key, session);
    if (existing) {
      if (existing.eventHash !== eventHash) throw new Error('Event ID already used for another delivery.');
      return { id: existing._id.toString(), seq: existing.seq };
    }

    const { match, seq } = await repository.allocateSequence(ball.matchId, session);
    const innings = await repository.findInnings(ball.matchId, ball.inningsId, session);
    if (!innings || innings.inningsNumber !== match.currentInnings || match.status === 'COMPLETED') {
      throw new RangeError('Delivery requires the current innings of an unfinished match.');
    }

    const { scoringState, extras } = innings.toObject();
    const { delivery, innings: score, overEnded } = applyValidatedDelivery({
      ...scoringState, target: scoringState?.target ?? undefined, maxOvers: scoringState?.maxOvers ?? undefined,
      matchId: ball.matchId, inningsId: ball.inningsId, format: match.format,
      status: innings.status, totalRuns: innings.totalRuns, totalWickets: innings.totalWickets,
      legalBalls: innings.legalBalls, extras,
    }, ball);

    const saved = await repository.insertDelivery({
      ...delivery, seq, eventId: key, eventHash,
      newBatter: ball.newBatter, crossedOnRunOut: ball.crossedOnRunOut,
    }, session);
    const { striker, nonStriker, dismissedBatters, target, maxOvers } = score;
    innings.set({
      totalRuns: score.totalRuns, totalWickets: score.totalWickets, legalBalls: score.legalBalls,
      extras: score.extras, status: score.status,
      scoringState: { striker, nonStriker, dismissedBatters, target, maxOvers },
    });
    await innings.save({ session });
    if (saved.wicket) {
      await new WicketAlert({ matchId: match._id, seq,
        score: score.totalRuns + '/' + score.totalWickets }).save({ session });
    }
    if (score.status === 'COMPLETED') {
      await new InningsSummary({ matchId: match._id, innings: innings.inningsNumber }).save({ session });
    }
    if (overEnded || score.status === 'COMPLETED') {
      await queueOver({
        matchId: match._id, innings: innings.inningsNumber, over: delivery.over,
      }, innings._id, session);
    }
    await recordPending({
      matchId: match._id, deliveryId: saved._id, innings: innings.inningsNumber, deliverySeq: seq,
    }, session);
    balls.push(ballPayload(saved.toObject({ versionKey: false }), innings));
    return { id: saved._id.toString(), seq };
  }

  // Simulator ticks commit the delivery, innings transition and lease together.
  if (!transaction) return deliveryTransaction(ball.matchId, write);
  if (!transaction.session.inTransaction()) throw new Error('Expected an active delivery transaction.');
  return write(transaction);
}

export const historyQuery = z.strictObject({
  since: z.string().regex(/^\d+$/, 'since must be a non-negative integer.')
    .transform(Number).pipe(z.int().nonnegative()).default(0),
});

export async function getBallHistory(id: string, query: unknown) {
  const { since } = historyQuery.parse(query);
  const identifier = matchIdentifier.parse(id);
  const match = await resolveMatchId(identifier);
  if (!match) return null;
  return { balls: await repository.history(match._id, since) };
}
