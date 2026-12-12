import { User } from "../models/User.js";
import { AUTH_COOKIE_NAME } from "../utils/authCookie.js";
import { verifyAuthToken } from "../utils/jwt.js";
import { HttpError } from "../utils/httpError.js";

export function createAuthenticate({ config, UserModel = User, verifyToken = verifyAuthToken }) {
  return async function authenticate(req, res, next) {
    const token = req.cookies?.[AUTH_COOKIE_NAME];
    if (!token) {
      return next(new HttpError(401, "Authentication required."));
    }

    let payload;
    try {
      payload = verifyToken(token, config.jwtSecret);
    } catch {
      return next(new HttpError(401, "Authentication required."));
    }

    if (typeof payload?.sub !== "string" || !payload.sub) {
      return next(new HttpError(401, "Authentication required."));
    }

    const user = await UserModel.findById(payload.sub);
    if (!user) {
      return next(new HttpError(401, "Authentication required."));
    }

    req.user = user;
    return next();
  };
}

export function authorizeRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, "You are not authorized to access this resource."));
    }
    return next();
  };
}
