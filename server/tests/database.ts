import mongoose from 'mongoose';

export async function connectTestDatabase(dbName: string) {
  if (process.env.NODE_ENV === 'production') throw new Error('Tests cannot run with NODE_ENV=production.');
  if (!dbName.includes('_test_')) throw new Error('Test database names must include _test_.');
  const configured = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
  if (configured) {
    const host = new URL(configured).hostname;
    const localHosts = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
    if (!localHosts.has(host) && process.env.ALLOW_REMOTE_TEST_MONGODB !== 'true') {
      throw new Error('Remote test MongoDB requires ALLOW_REMOTE_TEST_MONGODB=true.');
    }
  }
  const local = process.env.MONGODB_URI?.match(/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?=\/|$)/)?.[0];
  const uri = process.env.TEST_MONGODB_URI || (local || 'mongodb://127.0.0.1:27017') + '/?directConnection=true';
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name !== dbName) throw new Error('Unexpected test database.');
}
