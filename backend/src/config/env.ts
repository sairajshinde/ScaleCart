import dotenv from "dotenv";
import { z } from "zod";
dotenv.config();

const boolStr = z.string().optional().transform((v) => v === "true" || v === "1");
const parsed = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4002),
  CORS_ORIGIN: z.string().default("http://localhost:5174,http://localhost:5173"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  MONGO_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/scalecart"),
  REDIS_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(16).default("dev-only-access-secret-change-in-production"),
  JWT_REFRESH_SECRET: z.string().min(16).default("dev-only-refresh-secret-change-in-production"),
  COOKIE_SECURE: boolStr,
}).safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid env:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = { ...parsed.data, corsOrigins: parsed.data.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean) };
