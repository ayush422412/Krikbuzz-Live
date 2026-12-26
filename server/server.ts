import app from './src/app.ts';
import { bootstrapAdmin } from './src/services/bootstrapAdmin.ts';
import { createServer } from 'node:http';
import { attachSocketServer } from './src/sockets/index.ts';
import { logger } from './src/utils/logger.ts';
import { connectDatabase } from './src/config/database.ts';
import { connectRedis, redisClient } from './src/config/redis.ts';
import { startSimulator } from './src/simulator/lifecycle.ts';
import { startPredictionScoring } from './src/services/predictionScoring.ts';
import OverResult from './src/models/OverResult.ts';
import Prediction from './src/models/Prediction.ts';
import Commentary from './src/models/Commentary.ts';
import InningsSummary from './src/models/InningsSummary.ts';
import { startCommentary } from './src/services/commentaryWorker.ts';
import { startWicketPush } from './src/services/wicketPush.ts';
import PushSubscription from './src/models/PushSubscription.ts';
import WicketAlert from './src/models/WicketAlert.ts';
import { startBallDistribution } from './src/services/ballDistribution.ts';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { validateJwtConfig } from './src/utils/jwt.ts';
import { origins } from './src/config/origins.ts';

const port = process.env.PORT || 5000;
export const server = createServer(app);

try {
  validateJwtConfig();
  if (process.env.NODE_ENV === 'production' && (!origins.length || origins.some(origin => {
    try {
      const url = new URL(origin);
      return !['http:', 'https:'].includes(url.protocol) || url.origin !== origin;
    } catch { return true; }
  }))) throw new Error('Configure valid CORS_ORIGINS for production.');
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
  await bootstrapAdmin();
  await Promise.all([PushSubscription.init(), WicketAlert.init()]);
  await Promise.all([Prediction.init(), OverResult.init(), Commentary.init(), InningsSummary.init()]);
  const io = attachSocketServer(server);
  const distribution = process.env.REDIS_URL
    ? await startBallDistribution(io, 'krikbuzz:socket:v1:' + mongoose.connection.name)
    : undefined;
  if (distribution) await connectRedis();
  else logger.warn('Real-time service degraded, socket broadcasts are local only');
  app.locals.realtimeAvailable = distribution?.available;
  server.listen(port);
  await once(server, 'listening');
  logger.info({ port }, 'Krikbuzz Live backend listening');
  const simulator = startSimulator(io);
  const scoring = startPredictionScoring();
  const commentary = await startCommentary(io);
  const push = await startWicketPush();

  async function shutdown() {
    app.locals.realtimeAvailable = undefined;
    const deadline = setTimeout(() => {
      logger.warn('Shutdown deadline reached, closing remaining connections');
      server.closeAllConnections();
      process.exit(1);
    }, 20000).unref();
    // Socket.IO closes its clients and the shared HTTP listener.
    await Promise.all([io.close(), simulator.stop(), scoring.stop(), commentary?.stop(), push?.stop()]);
    await distribution?.stop();
    if (redisClient?.isOpen) redisClient.destroy();
    await mongoose.disconnect();
    clearTimeout(deadline);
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
  logger.fatal({ type: error instanceof Error ? error.name : 'Unknown' }, 'Backend startup failed');
  process.exit(1);
}
