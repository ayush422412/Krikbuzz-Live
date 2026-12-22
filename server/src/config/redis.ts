import { createClient } from 'redis';
import { logger } from '../utils/logger.ts';

type Client = ReturnType<typeof createClient>;
export let redisClient: Client | undefined;
let connecting: Promise<Client> | undefined;

function redisErrorCode(error: unknown) {
  if (!(error instanceof Error)) return 'RedisError';
  return 'code' in error && error.code ? error.code : error.name;
}

export async function connectRedis() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL is required');
  if (connecting) return connecting;
  if (redisClient?.isReady) return redisClient;

  try {
    if (!redisClient) {
      redisClient = createClient({
        url,
        disableOfflineQueue: true,
        socket: {
          connectTimeout: 5000,
          reconnectStrategy: retries => Math.min(5000, 250 * 2 ** Math.min(retries, 5)),
        },
      });
      redisClient.on('ready', () => logger.info('Redis connected'));
      redisClient.on('error', (error) => {
        logger.error({ code: redisErrorCode(error) }, 'Redis error');
      });
    }

    connecting = redisClient.connect();
    return await connecting;
  } catch (error) {
    throw new Error(`Redis connection failed (${redisErrorCode(error)})`);
  } finally {
    connecting = undefined;
  }
}
