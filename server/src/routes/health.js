import { Router } from "express";
import { isDatabaseConnected } from "../db/connect.js";

export const healthRouter = Router();

healthRouter.get("/", (req, res) => {
  const connected = isDatabaseConnected();
  res.status(connected ? 200 : 503).json({
    status: connected ? "ok" : "unavailable",
  });
});
