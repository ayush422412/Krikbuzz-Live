import mongoose from 'mongoose';

let connecting;

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  connecting ??= mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
    .then(() => {
      console.log('MongoDB connected');
      return mongoose.connection;
    })
    .catch((error) => {
      throw new Error(`MongoDB connection failed (${error.name})`);
    })
    .finally(() => { connecting = undefined; });

  return connecting;
}

mongoose.connection.on('error', (error) => {
  console.error('MongoDB error:', error.name);
});
