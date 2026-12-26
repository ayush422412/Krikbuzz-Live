import type { ClientSession, Types } from 'mongoose';
import Commentary from '../models/Commentary.ts';
import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';

interface Reference {
  matchId: Types.ObjectId;
  deliveryId: Types.ObjectId;
  innings: number;
  deliverySeq: number;
}

export function recordPending(reference: Reference, session: ClientSession) {
  return new Commentary(reference).save({ session });
}

// Claim briefly. Even if Redis loses the job or this process dies, the row
// becomes eligible again without an in-memory retry list.
export function claimDue() {
  const cutoff = process.env.COMMENTARY_START_AT;
  return Commentary.findOneAndUpdate(
    { status: 'pending', nextCheck: { $lte: new Date() },
      ...(cutoff && { createdAt: { $gte: new Date(cutoff) } }) },
    { $set: { nextCheck: new Date(Date.now() + 30000) } },
    { sort: { nextCheck: 1 }, returnDocument: 'after' },
  ).lean();
}

export async function deliveryFacts(id: string) {
  const row = await Commentary.findOne({ _id: id, status: 'pending' }).lean();
  if (!row) return null;
  const ball = await Delivery.findOne({
    _id: row.deliveryId, matchId: row.matchId, seq: row.deliverySeq,
  }).lean().orFail();
  const innings = await Innings.findOne({
    _id: ball.inningsId, matchId: row.matchId, inningsNumber: row.innings,
  }).select('battingTeam bowlingTeam').lean().orFail();
  return { ball, innings: row.innings, battingTeam: innings.battingTeam, bowlingTeam: innings.bowlingTeam };
}

export function finish(id: string, text: string) {
  return Commentary.findOneAndUpdate({ _id: id, status: 'pending' }, {
    $set: { text, status: 'completed' }, $unset: { nextCheck: 1 },
  }, { returnDocument: 'after', runValidators: true, writeConcern: { w: 'majority' } }).lean();
}

export function fail(id: string) {
  return Commentary.updateOne({ _id: id, status: 'pending' },
    { $set: { status: 'failed' }, $unset: { nextCheck: 1 } });
}

export function retryFailed() {
  return Commentary.updateMany({ status: 'failed' }, {
    $set: { status: 'pending', nextCheck: new Date() },
  });
}

export function history(matchId: Types.ObjectId, since: number, limit: number) {
  return Commentary.find({ matchId, status: 'completed', deliverySeq: { $gt: since } })
    .select('matchId innings deliverySeq text updatedAt').sort({ deliverySeq: 1 }).limit(limit + 1).lean();
}
