import mongoose from 'mongoose';
import { env } from './env.js';

/**
 * Establishes MongoDB connection via Mongoose.
 * Kept separate from app.js so unit/API tests can inject mocks or
 * connect to an isolated test database without side effects on import.
 */
export async function connectDatabase(uri = env.MONGODB_URI) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });
  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
