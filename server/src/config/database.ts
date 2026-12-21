import mongoose from 'mongoose';
import { logger } from '../utils/logger.ts';

let connecting: Promise<mongoose.Connection> | undefined;

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  connecting ??= mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
    .then(() => {
      logger.info('MongoDB connected');
      return mongoose.connection;
    })
    .catch((error) => {
      throw new Error(`MongoDB connection failed (${error.name})`);
    })
    .finally(() => { connecting = undefined; });

  return connecting;
}

mongoose.connection.on('error', (error) => {
  logger.error({ type: error.name }, 'MongoDB error');
});
