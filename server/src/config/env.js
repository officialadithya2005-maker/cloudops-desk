import "dotenv/config";

export function parseConfig(env = process.env) {
  const mongoUri = env.MONGODB_URI?.trim();
  if (!mongoUri || !/^mongodb(?:\+srv)?:\/\//i.test(mongoUri)) {
    throw new Error("MONGODB_URI must be a MongoDB connection URI.");
  }

  const portValue = env.PORT?.trim() || "5000";
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  return { mongoUri, port };
}

export function loadConfig() {
  return parseConfig();
}
