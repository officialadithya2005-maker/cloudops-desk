import { Router } from "express";
import { createAuthenticate } from "../middleware/authenticate.js";
import { requireSameOrigin } from "../middleware/requireSameOrigin.js";
import { Incident } from "../models/Incident.js";
import { Service } from "../models/Service.js";
import { User } from "../models/User.js";
import { createIncidentController } from "../controllers/incidentController.js";

export function createIncidentRouter({
  config,
  IncidentModel = Incident,
  ServiceModel = Service,
  UserModel = User,
} = {}) {
  const router = Router();
  const controller = createIncidentController({ IncidentModel, ServiceModel, UserModel });
  const authenticate = createAuthenticate({ config, UserModel });
  const requireOrigin = requireSameOrigin(config.clientOrigin);

  router.post("/", requireOrigin, authenticate, controller.create);
  router.get("/", authenticate, controller.list);
  router.get("/:id", authenticate, controller.get);
  router.patch("/:id", requireOrigin, authenticate, controller.update);
  router.delete("/:id", requireOrigin, authenticate, controller.remove);

  return router;
}
