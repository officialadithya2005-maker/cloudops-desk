import { Router } from "express";
import { createDashboardController } from "../controllers/dashboardController.js";
import { createAuthenticate } from "../middleware/authenticate.js";
import { Incident } from "../models/Incident.js";
import { Service } from "../models/Service.js";
import { User } from "../models/User.js";

export function createDashboardRouter({
  config,
  IncidentModel = Incident,
  ServiceModel = Service,
  UserModel = User,
} = {}) {
  const router = Router();
  const controller = createDashboardController({ IncidentModel, ServiceModel });
  const authenticate = createAuthenticate({ config, UserModel });

  router.get("/summary", authenticate, controller.summary);

  return router;
}
