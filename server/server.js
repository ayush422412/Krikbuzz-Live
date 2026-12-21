import app from './src/app.js';
import { connectDatabase } from './src/config/database.js';
import { connectRedis } from './src/config/redis.js';

const port = process.env.PORT || 5000;

try {
  await connectDatabase();
  await connectRedis();

  app.listen(port, () => {
    console.log(`Krikbuzz Live backend listening on port ${port}`);
  }).on('error', (error) => {
    console.error('HTTP startup failed:', error.code);
    process.exit(1);
  });
} catch (error) {
  console.error('Backend startup failed:', error.message);
  process.exit(1);
}
