import app from './src/app.ts';
import { attachSocketServer } from './src/sockets/index.ts';
import { logger } from './src/utils/logger.ts';
import { connectDatabase } from './src/config/database.ts';
import { connectRedis, redisClient } from './src/config/redis.ts';
import { startSimulator } from './src/simulator/lifecycle.ts';
import { startBallDistribution } from './src/services/ballDistribution.ts';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import mongoose from 'mongoose';

const port = process.env.PORT || 5000;

try {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  while (true) {
    try {
      await connectDatabase();
      break;
    } catch {
      logger.warn('MongoDB unavailable at startup, retrying in two seconds');
      await delay(2000);
    }
  }
  // MongoDB coordinates the simulator. Redis reconnects independently.
  void connectRedis().catch(() => logger.warn('Redis unavailable'));

  const server = app.listen(port);
  const io = attachSocketServer(server);
  const distribution = process.env.REDIS_URL
    ? startBallDistribution('krikbuzz:balls:v1:' + mongoose.connection.name)
    : undefined;
  await once(server, 'listening');
  logger.info({ port }, 'Krikbuzz Live backend listening');
  const simulator = startSimulator();

  async function shutdown() {
    // Socket.IO closes its clients and the shared HTTP listener.
    await Promise.all([io.close(), simulator.stop()]);
    distribution?.stop();
    if (redisClient?.isOpen) redisClient.destroy();
    await mongoose.disconnect();
    logger.info('Backend stopped');
  }
  let stopping = false;
  function stop() {
    if (stopping) return;
    stopping = true;
    void shutdown().catch(() => {
      logger.error('Backend shutdown failed');
      process.exitCode = 1;
    });
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  logger.fatal('Backend startup failed: %s', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
}
