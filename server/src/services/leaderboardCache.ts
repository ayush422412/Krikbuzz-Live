import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { redisClient } from '../config/redis.ts';
import type { rankings } from '../repositories/predictionRepository.ts';
import { logger } from '../utils/logger.ts';

const keyFor = (id: Types.ObjectId) => 'krikbuzz:leaderboard:v1:' + id;
const options = { timeout: 150, rejectInFlight: true };
const count = z.int().nonnegative();
const cachedPage = z.object({
  leaderboard: z.array(z.object({
    rank: z.int().positive(), userId: z.string(), name: z.string(),
    points: count, exactPredictions: count, predictionsScored: count,
  })).max(20),
  pagination: z.object({ page: z.literal(1), limit: z.literal(20), total: count, totalPages: count }),
});

export async function cachedRankings(matchId: Types.ObjectId, load: () => ReturnType<typeof rankings>) {
  if (!redisClient?.isReady) return load();
  const client = redisClient.withCommandOptions(options);
  const key = keyFor(matchId);
  const marker = 'loading:' + randomUUID();
  try {
    const current = await client.set(key, marker, { NX: true, GET: true, EX: 3 });
    if (current) {
      if (current.startsWith('loading:')) return load();
      return cachedPage.parse(JSON.parse(current));
    }
  } catch {
    logger.warn('Leaderboard cache read failed, using MongoDB');
    return load();
  }

  const page = await load();
  try {
    // Scoring deletes the marker too, so an older query cannot refill a cleared key.
    await client.eval(
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('SET', KEYS[1], ARGV[2], 'EX', 3) end",
      { keys: [key], arguments: [marker, JSON.stringify(page)] },
    );
  } catch {
    logger.warn('Leaderboard cache write failed');
  }
  return page;
}

export async function invalidateRankings(matchId: Types.ObjectId) {
  if (!redisClient?.isReady) return;
  try {
    await redisClient.withCommandOptions(options).del(keyFor(matchId));
  } catch {
    logger.warn('Leaderboard invalidation failed, cached page will expire');
  }
}
