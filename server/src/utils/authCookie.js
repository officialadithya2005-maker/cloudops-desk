export const AUTH_COOKIE_NAME = "cloudops_token";
const AUTH_COOKIE_PATH = "/api/auth";

function getCookieOptions(config) {
  return {
    httpOnly: true,
    secure: config.nodeEnv === "production",
    sameSite: config.cookieSameSite,
    path: AUTH_COOKIE_PATH,
  };
}

export function setAuthCookie(res, token, config) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...getCookieOptions(config),
    maxAge: config.jwtExpiresInSeconds * 1000,
  });
}

export function clearAuthCookie(res, config) {
  res.clearCookie(AUTH_COOKIE_NAME, getCookieOptions(config));
}
