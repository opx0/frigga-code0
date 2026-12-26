import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { GitHubAdapterService } from './services/GitHubAdapterService.js';
import { WorkspaceCrudService } from './services/WorkspaceCrudService.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();

  await mongoose.connect(env.MONGODB_URI);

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
  });

  const server = app.listen(env.PORT, () => {
    console.log(`ShipTrace API listening on http://localhost:${env.PORT}/api/v1`);
    if (staticDir) {
      console.log(`Serving production client bundle from ${staticDir}`);
    }
  });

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
