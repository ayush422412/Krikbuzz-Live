import { randomUUID } from 'node:crypto';
import { createRedisClient } from '../config/redis.ts';
import { logger } from '../utils/logger.ts';
import { publishBalls } from './ballPublisher.ts';
import { subscribeBalls } from './ballSubscriber.ts';
import { deliveryEvents } from './deliveryTransaction.ts';
import type { LiveServer } from '../sockets/index.ts';
import { installAdapter } from '../sockets/redisAdapter.ts';

export async function startBallDistribution(io: LiveServer, key: string, bus = deliveryEvents) {
  if (io.httpServer.listening) throw new Error('Install the Redis adapter before listening');
  const name = 'krikbuzz-' + randomUUID();
  const publisher = createRedisClient(name + '-publisher');
  const subscriber = createRedisClient(name + '-subscriber');
  let publishing = true;
  let stopped = false;
  function available() {
    return !stopped && publisher.isReady && subscriber.isReady && publishing;
  }
  function reportPublish(success: boolean) {
    publishing = success;
  }
  function closeClients() {
    if (subscriber.isOpen) subscriber.destroy();
    if (publisher.isOpen) publisher.destroy();
  }
  let timeout: NodeJS.Timeout | undefined;
  let waitForUnsubscribe: Awaited<ReturnType<typeof installAdapter>>;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Adapter startup timed out')), 10000);
    });
    await Promise.race([Promise.all([publisher.connect(), subscriber.connect()]), deadline]);
    waitForUnsubscribe = await Promise.race([
      installAdapter(io, key, publisher, subscriber, reportPublish), deadline,
    ]);
  } catch (error) {
    closeClients();
    logger.error('Socket.IO Redis adapter initialization failed, server will not listen');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  const detach = publishBalls(io, bus);
  const unsubscribe = subscribeBalls(io, bus);
  logger.info('Socket.IO Redis adapter ready');
  for (const client of [publisher, subscriber]) {
    client.on('reconnecting', () => logger.warn('Real-time service degraded, reconnecting Redis adapter'));
    client.on('ready', () => {
      if (stopped || !publisher.isReady || !subscriber.isReady) return;
      publishing = true;
      logger.info('Socket.IO Redis adapter reconnected');
      bus.emit('resync');
    });
  }
  // Also repair a lost final publication when no later sequence exposes the gap.
  const timer = setInterval(() => bus.emit('resync'), 15000);
  timer.unref();
  return {
    publisher, subscriber, name, available,
    async stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      detach();
      unsubscribe();
      // Socket.IO initiates unsubscribe on close. Bound the wait if Redis stalls.
      let deadline: NodeJS.Timeout | undefined;
      try {
        await Promise.race([waitForUnsubscribe(), new Promise<void>(resolve => {
          deadline = setTimeout(resolve, 2000);
        })]);
      } finally {
        clearTimeout(deadline);
        closeClients();
      }
      logger.info('Socket.IO Redis adapter stopped');
    },
  };
}
