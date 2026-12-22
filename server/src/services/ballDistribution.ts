import { randomUUID } from 'node:crypto';
import { createRedisClient } from '../config/redis.ts';
import { logger } from '../utils/logger.ts';
import { publishBalls } from './ballPublisher.ts';
import { subscribeBalls } from './ballSubscriber.ts';
import { deliveryEvents } from './deliveryTransaction.ts';

export function startBallDistribution(channel: string, bus = deliveryEvents) {
  const name = 'krikbuzz-' + randomUUID();
  const publisher = createRedisClient(name + '-publisher');
  const subscriber = createRedisClient(name + '-subscriber');
  const detach = publishBalls(publisher, channel, bus);
  const ready = Promise.all([
    publisher.connect(),
    subscriber.connect().then(() => subscribeBalls(subscriber, channel, bus)),
  ]);
  let stopped = false;
  void ready.catch(() => {
    if (!stopped) logger.warn('Ball distribution unavailable');
  });
  // Also repair a lost final publication when no later sequence exposes the gap.
  const timer = setInterval(() => bus.emit('resync'), 15000);
  timer.unref();
  return {
    ready, publisher, subscriber, name,
    stop() {
      stopped = true;
      clearInterval(timer);
      detach();
      if (subscriber.isOpen) subscriber.destroy();
      if (publisher.isOpen) publisher.destroy();
    },
  };
}
