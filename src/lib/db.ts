import mongoose from "mongoose";
import { getMongoUri } from "@/lib/env";

declare global {
  var mongooseConnection: Promise<typeof mongoose> | undefined;
}

// Mongoose reconnects on its own; the cache only needs resetting after an explicit disconnect.
export function connectDb(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 0) global.mongooseConnection = undefined;
  global.mongooseConnection ??= mongoose.connect(getMongoUri(), { serverSelectionTimeoutMS: 5000 }).catch((error) => {
    global.mongooseConnection = undefined;
    throw error;
  });
  return global.mongooseConnection;
}

export async function isDbReady(timeoutMs = 2000): Promise<boolean> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const expired = new Promise<never>((_, reject) => timeout.addEventListener("abort", () => reject(timeout.reason)));
  try {
    await Promise.race([connectDb().then(() => mongoose.connection.db!.admin().ping()), expired]);
    return true;
  } catch {
    return false;
  }
}
