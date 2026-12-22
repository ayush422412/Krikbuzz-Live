import type { ClientSession, Types } from 'mongoose';
import Delivery, { type DeliveryData } from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';

export function transaction<T>(work: (session: ClientSession) => Promise<T>) {
  return Delivery.db.transaction(work, {
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' },
    readPreference: 'primary',
  });
}

export function findEvent(matchId: string, eventId: string, session: ClientSession) {
  return Delivery.findOne({ matchId, eventId }).select('+eventHash').session(session).lean();
}

export async function allocateSequence(matchId: string, session: ClientSession) {
  // This write serializes writers for one match. A transaction retry sees fresh state.
  const match = await Match.findByIdAndUpdate(matchId, { $inc: { lastDeliverySeq: 1 } }, {
    session, returnDocument: 'after', timestamps: false,
  }).select('format status currentInnings +lastDeliverySeq').lean();
  if (!match || !match.lastDeliverySeq) throw new Error('Match or sequence unavailable.');

  let seq = match.lastDeliverySeq;
  if (seq === 1) {
    // Only needed on first use for matches with pre-counter history.
    const latest = await Delivery.findOne({ matchId }).sort({ seq: -1 }).select('seq').session(session).lean();
    if (latest) {
      seq = latest.seq + 1;
      await Match.updateOne({ _id: matchId }, { $set: { lastDeliverySeq: seq } },
        { session, timestamps: false, runValidators: true });
    }
  }
  return { match, seq };
}

export function findInnings(matchId: string, inningsId: string, session: ClientSession) {
  return Innings.findOne({ _id: inningsId, matchId }).select('+scoringState').session(session);
}

type AllocatedDelivery = Omit<DeliveryData, 'matchId' | 'inningsId' | 'timestamp'> & {
  matchId: string;
  inningsId: string;
  eventId: string;
  eventHash: string;
};

export function insertDelivery(data: AllocatedDelivery, session: ClientSession) {
  const delivery = new Delivery(data);
  delivery.$locals.sequenceAllocated = true;
  return delivery.save({ session });
}

export function history(matchId: Types.ObjectId, since: number) {
  // Driver batches are a transport detail, not a limit on replay length.
  return Delivery.find({ matchId, seq: { $gt: since } })
    .select('-__v').sort({ seq: 1 }).batchSize(256).lean();
}
