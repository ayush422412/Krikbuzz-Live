import { redisClient } from '../config/redis.ts';
import type { matchVersion } from '../repositories/matchRepository.ts';
import { logger } from '../utils/logger.ts';

const seconds = Number(process.env.SCOREBOARD_CACHE_TTL_SECONDS);
const ttl = Number.isInteger(seconds) && seconds > 0 && seconds <= 60 ? seconds : 3;
const options = { timeout: 150, rejectInFlight: true };

// The scoring transaction advances the sequence. Even a delayed cache write
// for the previous snapshot cannot overwrite the new revision.
type Revision = Pick<NonNullable<Awaited<ReturnType<typeof matchVersion>>>,
  '_id' | 'lastDeliverySeq' | 'currentInnings' | 'status' | 'updatedAt'>;

export function scoreboardKey(match: Revision) {
  return ['krikbuzz:scoreboard:v1', match._id, match.lastDeliverySeq ?? 0,
    match.currentInnings, match.status, match.updatedAt.getTime()].join(':');
}

export async function readScoreboard(key: string) {
  if (!redisClient?.isReady) return null;
  try {
    const value = await redisClient.withCommandOptions(options).get(key);
    if (value) {
      const board = JSON.parse(value);
      if (board?.match && 'innings' in board && Array.isArray(board.recentDeliveries)) return board;
    }
  } catch {
    logger.warn('Scoreboard cache read failed, using MongoDB');
  }
  return null;
}

export async function cacheScoreboard(key: string, board: object) {
  if (!redisClient?.isReady) return;
  try {
    await redisClient.withCommandOptions(options).set(key, JSON.stringify(board), { EX: ttl });
  } catch {
    logger.warn('Scoreboard cache write failed');
  }
}
