import type { ClientSession, Types } from 'mongoose';
import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import Prediction, { type PredictionData } from '../models/Prediction.ts';
import OverResult from '../models/OverResult.ts';
import type { PredictionInput } from '../validators/predictionValidator.ts';
import { matchFilter } from './matchRepository.ts';

export function lockMatch(id: string, session: ClientSession) {
  // Delivery allocation writes this same match. A racing transaction must retry
  // with a fresh snapshot. Leave the delivery sequence and scoreboard time alone.
  return Match.findOneAndUpdate(matchFilter(id), { $inc: { __v: 1 } },
    { session, timestamps: false }).select('status format currentInnings').lean();
}

export function findInnings(matchId: Types.ObjectId, inningsNumber: number, session: ClientSession) {
  return Innings.findOne({ matchId, inningsNumber }).select('status legalBalls +scoringState').session(session).lean();
}

export function started(inningsId: Types.ObjectId, over: number, session: ClientSession) {
  return Delivery.exists({ inningsId, over: { $gte: over } }).session(session);
}

export function insert(matchId: Types.ObjectId, userId: string, input: PredictionInput, session: ClientSession) {
  return new Prediction({ matchId, userId, ...input }).save({ session });
}

type OverKey = Pick<PredictionData, 'matchId' | 'innings' | 'over'>;

export function queueOver(key: OverKey, inningsId: Types.ObjectId, session: ClientSession) {
  return new OverResult({ ...key, inningsId }).save({ session });
}

export function pendingOvers() {
  return OverResult.find({ scored: false }).sort({ updatedAt: 1 }).limit(32).lean();
}

export async function overTotal(inningsId: Types.ObjectId, over: number) {
  const [row] = await Delivery.aggregate<{ runs: number }>([
    { $match: { inningsId, over } },
    { $group: { _id: null, runs: { $sum: '$totalRuns' } } },
  ]);
  if (!row || !Number.isSafeInteger(row.runs)) throw new Error('Invalid delivery history');
  return row.runs;
}

export function award({ matchId, innings, over }: OverKey, bucket: PredictionData['bucket'], points: number) {
  return Prediction.updateMany({ matchId, innings, over, bucket, status: 'pending' },
    { $set: { points, status: 'scored' } }, { writeConcern: { w: 'majority' } });
}

export function finishResult(_id: Types.ObjectId, totalRuns: number, bucket: PredictionData['bucket']) {
  return OverResult.updateOne({ _id, scored: false }, { $set: { totalRuns, bucket, scored: true } },
    { writeConcern: { w: 'majority' }, runValidators: true });
}

export function deferResult(_id: Types.ObjectId) {
  return OverResult.updateOne({ _id, scored: false }, { $set: { updatedAt: new Date() } });
}
