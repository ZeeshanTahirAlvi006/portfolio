import mongoose from 'mongoose';
import { env } from './env';

mongoose.set('sanitizeFilter', true);

export async function connectDB(): Promise<typeof mongoose> {
  const options: mongoose.ConnectOptions = {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 100, // Enforces PERF-M-003 floor
  };

  try {
    const conn = await mongoose.connect(env.MONGODB_URI, options);
    console.log(`[Database] MongoDB Atlas Connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    console.error('[Database] MongoDB connection error:', error);
    process.exit(1);
  }
}

export async function disconnectDB(): Promise<void> {
  try {
    await mongoose.connection.close(false);
    console.log('[Database] MongoDB connection closed gracefully');
  } catch (error) {
    console.error('[Database] Error closing MongoDB connection:', error);
  }
}
