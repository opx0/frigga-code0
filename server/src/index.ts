import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { loadEnv, parseHttpListenTarget } from './config/env.js';
import { GitHubAdapterService } from './services/GitHubAdapterService.js';
import { WorkspaceCrudService } from './services/WorkspaceCrudService.js';

let mongoConnectPromise: Promise<typeof mongoose> | null = null;

function ensureMongoConnected(uri: string): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose);
  }
  if (!mongoConnectPromise) {
    mongoConnectPromise = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 8000 })
      .catch((err) => {
        mongoConnectPromise = null;
        throw err;
      });
  }
  return mongoConnectPromise;
}

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const isLambdaWeb = Boolean(process.env.AWS_LAMBDA_HTTP_ENDPOINT?.trim());
  const listenTarget = parseHttpListenTarget(process.env.AWS_LAMBDA_HTTP_ENDPOINT, env.PORT);

  if (isLambdaWeb) {
    // Bind HTTP promptly to satisfy Lambda Web Functions' 10s init deadline; API routes await readiness.
    void ensureMongoConnected(env.MONGODB_URI).catch((err) => {
      console.error('Initial MongoDB connection failed (will retry on request):', err);
    });
  } else {
    await ensureMongoConnected(env.MONGODB_URI);
  }

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const shouldServeStatic = env.NODE_ENV === 'production' || env.SERVE_STATIC === 'true';
  const staticDir = shouldServeStatic
    ? path.resolve(__dirname, '../../client/dist')
    : undefined;

  const githubAdapter = new GitHubAdapterService({
    token: env.GITHUB_TOKEN,
  });
  const workspaceService = new WorkspaceCrudService(githubAdapter);
  const app = createApp({
    clientOrigin: env.CLIENT_ORIGIN,
    staticDir,
    githubAdapter,
    workspaceService,
    ensureDatabaseConnection: () => ensureMongoConnected(env.MONGODB_URI),
  });

  const onListening = () => {
    const hostDisplay = listenTarget.host ?? 'localhost';
    console.log(`ShipTrace API listening on http://${hostDisplay}:${listenTarget.port}/api/v1`);
    if (staticDir) {
      console.log(`Serving production client bundle from ${staticDir}`);
    }
  };

  const server = listenTarget.host
    ? app.listen(listenTarget.port, listenTarget.host, onListening)
    : app.listen(listenTarget.port, onListening);

  const shutdown = async () => {
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('Failed to start ShipTrace server:', err);
  process.exit(1);
});
