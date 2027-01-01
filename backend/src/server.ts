import http from "http";
import { createApp } from "./app";
import { closeDB, closeRedis, connectDB, connectRedis, env, logger } from "./config";

async function bootstrap() {
  await connectDB();
  await connectRedis();
  const server = http.createServer(createApp());
  server.listen(env.PORT, () => logger.info({ port: env.PORT }, "ScaleCart API started"));
  const shutdown = () => server.close(async () => { await closeRedis(); await closeDB(); process.exit(0); });
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
bootstrap().catch((err) => { logger.fatal({ err }, "Failed to start"); process.exit(1); });
