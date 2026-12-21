import { createClient } from 'redis';

export let redisClient;
let connecting;

export async function connectRedis() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL is required');
  if (connecting) return connecting;
  if (redisClient?.isReady) return redisClient;

  try {
    if (!redisClient) {
      redisClient = createClient({
        url,
        socket: { connectTimeout: 5000, reconnectStrategy: false },
      });
      redisClient.on('ready', () => console.log('Redis connected'));
      redisClient.on('error', (error) => {
        console.error('Redis error:', error.code || error.name);
      });
    }

    connecting = redisClient.connect();
    return await connecting;
  } catch (error) {
    throw new Error(`Redis connection failed (${error.code || error.name})`);
  } finally {
    connecting = undefined;
  }
}
