import mongoose from 'mongoose';

export async function connectTestDatabase(dbName: string) {
  const local = process.env.MONGODB_URI?.match(/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?=\/|$)/)?.[0];
  const uri = process.env.TEST_MONGODB_URI || (local || 'mongodb://127.0.0.1:27017') + '/?directConnection=true';
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  if (mongoose.connection.name !== dbName) throw new Error('Unexpected test database.');
}
