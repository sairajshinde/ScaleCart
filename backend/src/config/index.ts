import mongoose from "mongoose";
import Redis from "ioredis";
import pino from "pino";
import swaggerJSDoc from "swagger-jsdoc";
import { env } from "./env";
export { env };

export const logger = pino({
  level: env.LOG_LEVEL,
  ...(env.NODE_ENV === "development" ? { transport: { target: "pino-pretty", options: { colorize: true, ignore: "pid,hostname" } } } : {}),
});

export async function connectDB() {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  logger.info({ db: mongoose.connection.name }, "MongoDB connected");
}
export async function pingDB(): Promise<"up" | "down"> {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return "down";
    await mongoose.connection.db.admin().ping();
    return "up";
  } catch { return "down"; }
}
export async function closeDB() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

let redis: Redis | null = null;
let redisInit = false;
export function getRedis(): Redis | null {
  if (redisInit) return redis;
  redisInit = true;
  if (!env.REDIS_URL?.trim()) return null;
  const tls = env.REDIS_URL.startsWith("rediss://");
  redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2, ...(tls ? { tls: { rejectUnauthorized: true } } : {}) });
  redis.on("error", (e) => logger.warn({ err: e.message }, "Redis warning"));
  return redis;
}
export async function connectRedis() {
  const c = getRedis();
  if (!c) return;
  try { await c.connect(); } catch { /* optional */ }
}
export async function pingRedis(): Promise<"up" | "down" | "disabled"> {
  const c = getRedis();
  if (!c) return "disabled";
  try { return (await c.ping()) === "PONG" ? "up" : "down"; } catch { return "down"; }
}
export async function closeRedis() {
  if (redis) { try { await redis.quit(); } catch { redis.disconnect(); } redis = null; redisInit = false; }
}

export const swaggerSpec = swaggerJSDoc({
  definition: {
    openapi: "3.0.3",
    info: { title: "ScaleCart API", version: "1.0.0", description: "High-concurrency e-commerce API with atomic flash-sale stock reservation, cart, and order tracking." },
    servers: [{ url: `http://localhost:${env.PORT}/api` }],
    components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } } },
  },
  apis: ["./src/routes/*.ts", "./dist/routes/*.js"],
});
