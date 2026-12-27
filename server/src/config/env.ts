import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEnvPath = path.resolve(__dirname, '../../.env');
const rootEnvPath = path.resolve(__dirname, '../../../.env');

if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath });
}
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/shiptrace'),
  CLIENT_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  GITHUB_TOKEN: z.string().optional().default(''),
  SERVE_STATIC: z.enum(['true', 'false']).optional().default('false'),
});

type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(): AppEnv {
  return envSchema.parse(process.env);
}

export function parseHttpListenTarget(
  endpoint: string | undefined,
  fallbackPort: number,
): { host?: string; port: number } {
  const trimmed = endpoint?.trim();
  if (!trimmed) {
    return { port: fallbackPort };
  }

  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon <= 0 || lastColon === trimmed.length - 1) {
    return { port: fallbackPort };
  }

  const rawHost = trimmed.slice(0, lastColon).replace(/^\[|\]$/g, '').trim();
  const parsedPort = Number(trimmed.slice(lastColon + 1));
  if (!Number.isInteger(parsedPort) || parsedPort <= 0 || parsedPort > 65535) {
    return { port: fallbackPort };
  }

  return {
    host: rawHost || undefined,
    port: parsedPort,
  };
}
