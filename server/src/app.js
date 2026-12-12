import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { errorHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(morgan(":method :status :response-time ms"));
  app.use(express.json({ limit: "100kb" }));
  app.use("/health", healthRouter);
  app.use((req, res, next) => {
    const error = new Error("Not found");
    error.statusCode = 404;
    next(error);
  });
  app.use(errorHandler);

  return app;
}
