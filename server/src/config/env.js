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

  const jwtSecret = env.JWT_SECRET;
  if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long.");
  }

  const jwtExpiresInSecondsValue = env.JWT_EXPIRES_IN_SECONDS?.trim() || "3600";
  const jwtExpiresInSeconds = Number(jwtExpiresInSecondsValue);
  if (
    !/^\d+$/.test(jwtExpiresInSecondsValue) ||
    !Number.isSafeInteger(jwtExpiresInSeconds) ||
    jwtExpiresInSeconds < 1
  ) {
    throw new Error("JWT_EXPIRES_IN_SECONDS must be a positive integer.");
  }

  const clientOriginValue = env.CLIENT_ORIGIN?.trim() || "http://localhost:5173";
  let clientOrigin;
  try {
    const parsedOrigin = new URL(clientOriginValue);
    if (
      !["http:", "https:"].includes(parsedOrigin.protocol) ||
      parsedOrigin.origin !== clientOriginValue
    ) {
      throw new Error();
    }
    clientOrigin = parsedOrigin.origin;
  } catch {
    throw new Error("CLIENT_ORIGIN must be one absolute HTTP(S) origin without a path.");
  }

  const nodeEnv = env.NODE_ENV?.trim() || "development";
  if (!["development", "test", "production"].includes(nodeEnv)) {
    throw new Error("NODE_ENV must be development, test, or production.");
  }

  const cookieSameSite = (env.AUTH_COOKIE_SAME_SITE?.trim() || "lax").toLowerCase();
  if (!["lax", "strict", "none"].includes(cookieSameSite)) {
    throw new Error("AUTH_COOKIE_SAME_SITE must be lax, strict, or none.");
  }
  if (cookieSameSite === "none" && nodeEnv !== "production") {
    throw new Error("AUTH_COOKIE_SAME_SITE=none requires NODE_ENV=production.");
  }

  return {
    mongoUri,
    port,
    jwtSecret,
    jwtExpiresInSeconds,
    clientOrigin,
    nodeEnv,
    cookieSameSite,
  };
}

export function loadConfig() {
  return parseConfig();
}
