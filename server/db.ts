import mongoose from 'mongoose';
import { loadConfig, isPlaceholderMongoUri } from './config.js';

let memoryServer: { stop: () => Promise<boolean>; getUri: () => string } | null =
  null;
let activeMode: 'atlas' | 'mongodb' | 'in-memory' | 'disconnected' =
  'disconnected';

export function getDatabaseStatus(): {
  connected: boolean;
  mode: string;
  dbName: string;
  readyState: number;
} {
  return {
    connected: mongoose.connection.readyState === 1,
    mode: activeMode,
    dbName: mongoose.connection.name || loadConfig().mongoDbName,
    readyState: mongoose.connection.readyState,
  };
}

export async function connectDatabase(overrideUri?: string): Promise<void> {
  if (mongoose.connection.readyState === 1 && !overrideUri) {
    return;
  }

  const config = loadConfig();
  const targetUri = overrideUri ?? config.mongoUri;

  if (!overrideUri && isPlaceholderMongoUri(targetUri)) {
    if (config.useInMemoryDb) {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      memoryServer = await MongoMemoryServer.create();
      const memUri = memoryServer.getUri();
      await mongoose.connect(memUri, {
        dbName: config.mongoDbName,
        serverSelectionTimeoutMS: 10000,
      });
      activeMode = 'in-memory';
      console.warn(
        '[db] USE_IN_MEMORY_DB=true: running ephemeral in-memory MongoDB. Replace MONGODB_URI in .env with your MongoDB Atlas URI for persistence.'
      );
      return;
    }

    throw new Error(
      'MongoDB Atlas URI is not configured. Open .env and set MONGODB_URI to your real MongoDB Atlas connection string (mongodb+srv://...), or set USE_IN_MEMORY_DB=true for ephemeral local testing.'
    );
  }

  const maxAttempts = 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await mongoose.connect(targetUri, {
        dbName: config.mongoDbName,
        serverSelectionTimeoutMS: 20000,
      });
      activeMode = targetUri.startsWith('mongodb+srv://') ? 'atlas' : 'mongodb';
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }
  throw lastErr;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  activeMode = 'disconnected';
}
