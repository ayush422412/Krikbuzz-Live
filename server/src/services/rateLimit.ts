import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { redisClient } from '../config/redis.ts';
import { logger } from '../utils/logger.ts';

type Admission =
  | { status: 'reserved'; release: () => Promise<void> }
  | { status: 'limited'; retryAfter: number }
  | { status: 'unavailable' };

// Use the same Redis clock for all servers. Reserve before moderation so that
// concurrent requests cannot all pass a separate read-then-increment check.
const reserve = `
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)
  local window = tonumber(ARGV[1])
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
  if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return math.ceil((tonumber(oldest[2]) + window - now) / 1000)
  end
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
  return 0
`;

// Only for a standalone server explicitly running without Redis.
const local = new Map<string, Map<string, number>>();

function reserveLocal(key: string, id: string, limit: number, windowMs: number): Admission {
  const now = Date.now();
  const slots = local.get(key) ?? new Map<string, number>();
  for (const [slot, until] of slots) if (until <= now) slots.delete(slot);
  if (slots.size >= limit) {
    return { status: 'limited', retryAfter: Math.ceil((Math.min(...slots.values()) - now) / 1000) };
  }
  local.set(key, slots);
  slots.set(id, now + windowMs);
  function remove() {
    slots.delete(id);
    if (!slots.size && local.get(key) === slots) local.delete(key);
  }
  const timer = setTimeout(remove, windowMs).unref();
  return { status: 'reserved', release: async () => { clearTimeout(timer); remove(); } };
}

export function reserveChat(userId: string, client = redisClient) {
  return reserveWindow('krikbuzz:chat:limit:' + userId, 5, 10000, client);
}

export function reserveQuestion(userId: string) {
  return reserveWindow('krikbuzz:ask:limit:' + userId, 10, 60000);
}

export function reserveLogin(email: string) {
  const identity = createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  return reserveWindow('krikbuzz:login:limit:' + (mongoose.connection.name || 'default') + ':' + identity, 10, 15 * 60 * 1000);
}

export function reserveAuthRequest(address: string) {
  const identity = createHash('sha256').update(address).digest('hex');
  return reserveWindow('krikbuzz:auth:limit:' + (mongoose.connection.name || 'default') + ':' + identity, 120, 60000);
}

async function reserveWindow(key: string, limit: number, windowMs: number, client = redisClient): Promise<Admission> {
  const id = randomUUID();
  if (!process.env.REDIS_URL) return reserveLocal(key, id, limit, windowMs);
  try {
    if (!client?.isReady) throw new Error('Redis unavailable');
    const redis = client.withCommandOptions({ timeout: 500, rejectInFlight: true });
    const wait = await redis.eval(reserve, { keys: [key], arguments: [String(windowMs), String(limit), id] });
    if (typeof wait !== 'number' || !Number.isSafeInteger(wait) || wait < 0) throw new Error('Invalid limit result');
    if (wait) return { status: 'limited', retryAfter: wait };
    return {
      status: 'reserved',
      async release() {
        try {
          await redis.zRem(key, id);
        } catch {
          logger.warn('Rate reservation will expire automatically');
        }
      },
    };
  } catch {
    logger.warn('Distributed rate limit unavailable');
    return { status: 'unavailable' };
  }
}
