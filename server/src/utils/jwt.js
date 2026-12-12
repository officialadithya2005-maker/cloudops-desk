import jwt from "jsonwebtoken";

export function signAuthToken(userId, { secret, expiresInSeconds }) {
  return jwt.sign({}, secret, {
    algorithm: "HS256",
    subject: String(userId),
    expiresIn: expiresInSeconds,
  });
}

export function verifyAuthToken(token, secret) {
  try {
    return jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      throw new Error("Invalid or expired authentication token.");
    }
    throw error;
  }
}
