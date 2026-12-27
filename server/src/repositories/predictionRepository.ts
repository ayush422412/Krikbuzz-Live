import type { ClientSession, Types } from 'mongoose';
import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import Prediction, { type PredictionData } from '../models/Prediction.ts';
import OverResult from '../models/OverResult.ts';
import User from '../models/User.ts';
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

export function ownPrediction(key: OverKey, userId: string) {
  return Prediction.findOne({ ...key, userId }).select('innings over bucket points status -_id').lean();
}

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

export interface Ranking {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactPredictions: number;
  predictionsScored: number;
}

const archive = 'retired_prediction_totals';
const totals = {
  _id: '$userId',
  points: { $sum: '$points' },
  exactPredictions: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
  predictionsScored: { $sum: 1 },
};

// Only lifetime totals survive demo cleanup. The match deletion guards against double credit.
export async function archiveRankings(matchId: Types.ObjectId, session: ClientSession) {
  const rows = await Prediction.aggregate<Pick<Ranking, 'points' | 'exactPredictions' | 'predictionsScored'> & { _id: Types.ObjectId }>([
    { $match: { matchId, status: 'scored' } }, { $group: totals },
  ]).session(session);
  if (rows.length) await Prediction.db.collection(archive).bulkWrite(rows.map(({ _id, ...stats }) => ({
    updateOne: { filter: { _id }, update: { $inc: stats }, upsert: true },
  })), { session });
}

export async function rankings(matchId: Types.ObjectId | null, page: number, limit: number) {
  const [result] = await Prediction.aggregate<{ leaderboard: Ranking[]; counts: { total: number }[] }>([
    { $match: matchId ? { matchId, status: 'scored' } : { status: 'scored' } },
    { $group: totals },
    ...(!matchId ? [
      { $unionWith: { coll: archive, pipeline: [] } },
      { $group: {
        _id: '$_id', points: { $sum: '$points' },
        exactPredictions: { $sum: '$exactPredictions' }, predictionsScored: { $sum: '$predictionsScored' },
      } },
    ] : []),
    { $lookup: {
      from: User.collection.name, localField: '_id', foreignField: '_id',
      pipeline: [{ $project: { _id: 0, name: 1 } }], as: 'profile',
    } },
    { $unwind: '$profile' },
    // Rank by points alone. Break display ties only after assigning shared ranks.
    { $setWindowFields: { sortBy: { points: -1 }, output: { rank: { $rank: {} } } } },
    { $sort: { points: -1, _id: 1 } },
    { $facet: {
      counts: [{ $count: 'total' }],
      leaderboard: [
        { $skip: (page - 1) * limit }, { $limit: limit },
        { $project: {
          _id: 0, userId: { $toString: '$_id' }, name: '$profile.name',
          rank: 1, points: 1, exactPredictions: 1, predictionsScored: 1,
        } },
      ],
    } },
  ]).allowDiskUse(true).readConcern('snapshot');
  const total = result.counts[0]?.total ?? 0;
  return { leaderboard: result.leaderboard, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}
