import app from './src/app.js';
import { logger } from './src/utils/logger.js';
import { connectDatabase } from './src/config/database.js';
import { connectRedis } from './src/config/redis.js';

const port = process.env.PORT || 5000;

try {
  await connectDatabase();
  await connectRedis();

  app.listen(port, () => {
    logger.info({ port }, 'Krikbuzz Live backend listening');
  }).on('error', (error) => {
    logger.fatal({ code: error.code }, 'HTTP startup failed');
    process.exit(1);
  });
} catch (error) {
  logger.fatal('Backend startup failed: %s', error.message);
  process.exit(1);
}
