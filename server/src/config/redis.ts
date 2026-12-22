import { createClient } from 'redis';
import { logger } from '../utils/logger.ts';

export type Client = ReturnType<typeof createRedisClient>;
export let redisClient: Client | undefined;
let connecting: Promise<Client> | undefined;

function redisErrorCode(error: unknown) {
  if (!(error instanceof Error)) return 'RedisError';
  return 'code' in error && error.code ? error.code : error.name;
}

export function createRedisClient(name: string) {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL is required');
  const client = createClient({
    url, name, disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: retries => Math.min(5000, 250 * 2 ** Math.min(retries, 5)),
    },
  });
  client.on('ready', () => logger.info({ name }, 'Redis connected'));
  client.on('error', error => logger.warn({ name, code: redisErrorCode(error) }, 'Redis error'));
  return client;
}

export async function connectRedis() {
  if (connecting) return connecting;
  if (redisClient?.isReady) return redisClient;

  try {
    redisClient ??= createRedisClient('krikbuzz-cache');

    connecting = redisClient.connect();
    return await connecting;
  } catch (error) {
    throw new Error(`Redis connection failed (${redisErrorCode(error)})`);
  } finally {
    connecting = undefined;
  }
}
