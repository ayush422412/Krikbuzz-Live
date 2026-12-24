import type { ClientSession, Types } from 'mongoose';
import Delivery from '../models/Delivery.ts';
import Innings from '../models/Innings.ts';
import Match from '../models/Match.ts';
import Prediction from '../models/Prediction.ts';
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
