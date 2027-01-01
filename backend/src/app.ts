import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import { env, logger, swaggerSpec } from "./config";
import apiRouter, { errorHandler } from "./routes";

export function createApp() {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: (o, cb) => (!o || env.corsOrigins.includes(o) ? cb(null, true) : cb(new Error("CORS blocked"))), credentials: true }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (r) => r.url === "/api/health" } }));
  app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 500 }));
  app.get("/", (_req, res) => res.json({ name: "ScaleCart API", version: "1.0.0", docs: "/api-docs", health: "/api/health" }));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.use("/api", apiRouter);
  app.use((_req, res) => res.status(404).json({ success: false, message: "Route not found" }));
  app.use(errorHandler);
  return app;
}
