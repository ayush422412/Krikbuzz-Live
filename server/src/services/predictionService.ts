import { transaction } from '../repositories/deliveryRepository.ts';
import * as repository from '../repositories/predictionRepository.ts';
import { nextBall } from '../scoring/overs.ts';
import { matchIdentifier } from '../validators/matchValidator.ts';
import { leaderboardQuery, ownPredictionQuery, predictionSchema } from '../validators/predictionValidator.ts';
import { resolveMatchId } from '../repositories/matchRepository.ts';
import { cachedRankings } from './leaderboardCache.ts';

export async function ownPrediction(id: string, userId: string, query: unknown) {
  const position = ownPredictionQuery.parse(query);
  const match = await resolveMatchId(matchIdentifier.parse(id));
  if (!match) return null;
  return { prediction: await repository.ownPrediction({ ...position, matchId: match._id }, userId) };
}

export function globalLeaderboard(query: unknown) {
  const parsed = leaderboardQuery.safeParse(query);
  if (!parsed.success) return null;
  return repository.rankings(null, parsed.data.page, parsed.data.limit);
}

export async function leaderboard(id: string, query: unknown) {
  const { page, limit } = leaderboardQuery.parse(query);
  const match = await resolveMatchId(matchIdentifier.parse(id));
  if (!match) return null;
  const load = () => repository.rankings(match._id, page, limit);
  return page === 1 && limit === 20 ? cachedRankings(match._id, load) : load();
}

export class PredictionError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function submitPrediction(id: string, userId: string, body: unknown) {
  const identifier = matchIdentifier.parse(id);
  const input = predictionSchema.parse(body);
  try {
    return await transaction(async session => {
      const match = await repository.lockMatch(identifier, session);
      if (!match) throw new PredictionError('Match not found.', 404);
      if (match.status === 'COMPLETED') throw new PredictionError('Match has finished.', 409);
      if (input.innings > (match.format === 'TEST' ? 4 : 2)) {
        throw new PredictionError('Invalid innings for this match format.', 400);
      }
      if (input.innings !== match.currentInnings) {
        throw new PredictionError('Predictions are only open for the current innings.', 409);
      }
      const innings = await repository.findInnings(match._id, input.innings, session);
      const limit = innings?.scoringState?.maxOvers ?? (match.format === 'T20' ? 20 : match.format === 'ODI' ? 50 : null);
      if (limit && input.over > limit) throw new PredictionError('Over exceeds the innings limit.', 400);
      if (innings && (innings.status === 'COMPLETED' || input.over < nextBall(innings.legalBalls).over ||
          await repository.started(innings._id, input.over, session))) {
        throw new PredictionError('Predictions for this over are locked.', 409);
      }
      const prediction = await repository.insert(match._id, userId, input, session);
      return prediction.toObject({ versionKey: false });
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 11000) {
      throw new PredictionError('You already predicted this over.', 409);
    }
    throw error;
  }
}
