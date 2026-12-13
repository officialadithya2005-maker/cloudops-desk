import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { User } from "./models/User.js";
import { createAuthRouter } from "./routes/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.js";
import { createIncidentRouter } from "./routes/incidents.js";
import { createServiceRouter } from "./routes/services.js";
import { createDashboardRouter } from "./routes/dashboard.js";

export function createApp(config, {
  UserModel = User,
  IncidentModel,
  ServiceModel,
  authDependencies,
} = {}) {
  if (!config?.clientOrigin) {
    throw new Error("Application configuration must include CLIENT_ORIGIN.");
  }

  const app = express();

  app.use(helmet());
  app.use(morgan(":method :status :response-time ms"));
  app.use(cors({
    origin: (origin, callback) => {
      callback(null, origin === config.clientOrigin ? config.clientOrigin : false);
    },
    credentials: true,
  }));
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));
  app.use("/health", healthRouter);
  app.use("/api/auth", createAuthRouter({ config, UserModel, authDependencies }));
  app.use("/api/services", createServiceRouter({ config, UserModel, IncidentModel, ServiceModel }));
  app.use("/api/incidents", createIncidentRouter({ config, UserModel, IncidentModel, ServiceModel }));
  app.use("/api/dashboard", createDashboardRouter({ config, UserModel, IncidentModel, ServiceModel }));
  app.use((req, res, next) => {
    const error = new Error("Not found");
    error.statusCode = 404;
    next(error);
  });
  app.use(errorHandler);

  return app;
}
