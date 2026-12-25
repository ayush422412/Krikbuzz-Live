import type { ClientSession, Types } from 'mongoose';
import Delivery, { type DeliveryData } from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';

export async function leadingBatters(matchId: Types.ObjectId, inningsId: Types.ObjectId, through: number) {
  const rows = await Delivery.aggregate<{ _id: string; runs: number }>([
    { $match: { matchId, inningsId, seq: { $lte: through } } },
    { $group: { _id: '$batsman', runs: { $sum: '$runs' } } },
    { $sort: { runs: -1, _id: 1 } },
  ]);
  return rows.filter(row => row.runs === rows[0].runs && row.runs > 0);
}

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

export async function latestSequence(matchId: Types.ObjectId) {
  const last = await Delivery.findOne({ matchId }).sort({ seq: -1 }).select('seq').lean();
  return last?.seq ?? 0;
}

// Seed only the partially replayed innings. Earlier innings never contribute
// to its totals, and subsequent innings start at zero.
export async function replayScore(matchId: Types.ObjectId, inningsId: Types.ObjectId, since: number) {
  const innings = await Innings.findOne({ matchId, _id: inningsId })
    .select('inningsNumber status').lean().orFail();
  const last = innings.status === 'COMPLETED'
    ? await Delivery.findOne({ matchId, inningsId }).sort({ seq: -1 }).select('seq').lean()
    : null;
  const [prefix] = since ? await Delivery.aggregate<{
    totalRuns: number; legalBalls: number; totalWickets: number;
  }>([
    { $match: { matchId, inningsId, seq: { $lte: since } } },
    { $group: {
      _id: null, totalRuns: { $sum: '$totalRuns' },
      legalBalls: { $sum: { $cond: ['$isLegalDelivery', 1, 0] } },
      totalWickets: { $sum: { $cond: ['$wicket', 1, 0] } },
    } },
  ]) : [];
  return {
    inningsNumber: innings.inningsNumber, finalSeq: last?.seq,
    totalRuns: prefix?.totalRuns ?? 0, totalWickets: prefix?.totalWickets ?? 0,
    legalBalls: prefix?.legalBalls ?? 0,
  };
}
