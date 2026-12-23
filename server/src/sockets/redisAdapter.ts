import { createAdapter } from '@socket.io/redis-adapter';
import type { Client } from '../config/redis.ts';
import { logger } from '../utils/logger.ts';
import type { LiveServer } from './index.ts';

// The adapter issues Redis commands without awaiting their promises. Track
// subscription setup explicitly and handle rejected writes during an outage.
export async function installAdapter(io: LiveServer, key: string, pub: Client, sub: Client,
  reportPublish: (healthy: boolean) => void) {
  const subscriptions: Promise<void>[] = [];
  const closing: Promise<void>[] = [];
  const onClose = (work: Promise<void>) => closing.push(work.catch(() => {
    logger.warn('Redis adapter unsubscribe interrupted');
  }));
  const publisher = {
    on: pub.on.bind(pub), off: pub.off.bind(pub),
    pSubscribe: pub.pSubscribe.bind(pub), sSubscribe: pub.sSubscribe.bind(pub),
    sendCommand: pub.sendCommand.bind(pub),
    publish(channel: string, packet: string | Buffer) {
      if (!pub.isReady) return reportPublish(false);
      void pub.withCommandOptions({ timeout: 1500, rejectInFlight: true })
        .publish(channel, packet).then(() => reportPublish(true), () => {
          reportPublish(false);
          logger.warn('Redis adapter publish failed');
        });
    },
  };
  const subscriber = {
    on: sub.on.bind(sub), off: sub.off.bind(sub),
    subscribe: (...args: Parameters<Client['subscribe']>) => subscriptions.push(sub.subscribe(...args)),
    pSubscribe: (...args: Parameters<Client['pSubscribe']>) => subscriptions.push(sub.pSubscribe(...args)),
    unsubscribe: (...args: Parameters<Client['unsubscribe']>) => onClose(sub.unsubscribe(...args)),
    pUnsubscribe: (...args: Parameters<Client['pUnsubscribe']>) => onClose(sub.pUnsubscribe(...args)),
  };
  io.adapter(createAdapter(publisher, subscriber, { key, publishOnSpecificResponseChannel: true }));
  await Promise.all(subscriptions);
  return () => Promise.all(closing);
}
