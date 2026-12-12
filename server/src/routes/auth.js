import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { User } from "../models/User.js";
import { createAuthenticate } from "../middleware/authenticate.js";
import { requireSameOrigin } from "../middleware/requireSameOrigin.js";
import { createAuthController } from "../controllers/authController.js";

export function createAuthRouter({ config, UserModel = User, authDependencies = {} }) {
  const router = Router();
  const controller = createAuthController({ config, UserModel, ...authDependencies });
  const authenticate = createAuthenticate({ config, UserModel, verifyToken: authDependencies.verifyToken });
  const requireOrigin = requireSameOrigin(config.clientOrigin);
  const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { message: "Too many authentication attempts. Try again later." } },
  });

  router.post("/register", requireOrigin, authRateLimit, controller.register);
  router.post("/login", requireOrigin, authRateLimit, controller.login);
  router.post("/logout", requireOrigin, controller.logout);
  router.get("/me", authenticate, controller.me);

  return router;
}
