import { Router } from "express";
import { createServiceController } from "../controllers/serviceController.js";
import { createAuthenticate, authorizeRoles } from "../middleware/authenticate.js";
import { requireSameOrigin } from "../middleware/requireSameOrigin.js";
import { Incident } from "../models/Incident.js";
import { Service } from "../models/Service.js";
import { User } from "../models/User.js";

export function createServiceRouter({
  config,
  ServiceModel = Service,
  IncidentModel = Incident,
  UserModel = User,
} = {}) {
  const router = Router();
  const controller = createServiceController({ ServiceModel, IncidentModel });
  const authenticate = createAuthenticate({ config, UserModel });
  const requireOrigin = requireSameOrigin(config.clientOrigin);
  const requireAdmin = authorizeRoles("Admin");

  router.post("/", requireOrigin, authenticate, requireAdmin, controller.create);
  router.get("/", authenticate, controller.list);
  router.get("/:id", authenticate, controller.get);
  router.patch("/:id", requireOrigin, authenticate, requireAdmin, controller.update);
  router.delete("/:id", requireOrigin, authenticate, requireAdmin, controller.remove);

  return router;
}
