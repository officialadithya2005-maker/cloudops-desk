import mongoose from "mongoose";

export async function connectDatabase(uri) {
  return mongoose.connect(uri);
}

export async function disconnectDatabase() {
  return mongoose.disconnect();
}

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}
