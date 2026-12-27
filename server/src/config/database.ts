import mongoose from 'mongoose';
import { setServers } from 'node:dns';
import { isIP } from 'node:net';
import { logger } from '../utils/logger.ts';

let connecting: Promise<mongoose.Connection> | undefined;

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  // Some local networks refuse Node's default SRV resolver. Only override it
  // when explicitly configured for the deployment.
  const dnsServers = process.env.MONGODB_DNS_SERVERS?.split(',').map(value => value.trim()).filter(Boolean);
  if (dnsServers?.length) {
    if (dnsServers.some(server => !isIP(server))) throw new Error('MONGODB_DNS_SERVERS must contain IP addresses');
    setServers(dnsServers);
  }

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
