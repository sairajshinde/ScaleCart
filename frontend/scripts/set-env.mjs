import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const apiUrl =
  process.env.NG_APP_API_URL ||
  process.env.VITE_API_URL ||
  process.env.API_URL ||
  "/api";

const target = resolve("src/environments/environment.prod.ts");
mkdirSync(dirname(target), { recursive: true });
writeFileSync(
  target,
  `export const environment = {\n  production: true,\n  apiUrl: ${JSON.stringify(apiUrl)},\n};\n`,
  "utf8"
);
