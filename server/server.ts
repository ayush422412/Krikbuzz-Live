import app from './src/app.ts';
import { logger } from './src/utils/logger.ts';
import { connectDatabase } from './src/config/database.ts';
import { connectRedis } from './src/config/redis.ts';

const port = process.env.PORT || 5000;

try {
  await connectDatabase();
  await connectRedis();

  app.listen(port, () => {
    logger.info({ port }, 'Krikbuzz Live backend listening');
  }).on('error', (error: NodeJS.ErrnoException) => {
    logger.fatal({ code: error.code }, 'HTTP startup failed');
    process.exit(1);
  });
} catch (error) {
  logger.fatal('Backend startup failed: %s', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
}
