import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/api.js';
import type { GitHubAdapterService } from './services/GitHubAdapterService.js';
import type { WorkspaceCrudService } from './services/WorkspaceCrudService.js';

interface CreateAppOptions {
  clientOrigin?: string;
  staticDir?: string;
  githubAdapter?: GitHubAdapterService;
  workspaceService?: WorkspaceCrudService;
  ensureDatabaseConnection?: () => Promise<unknown>;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = (options?.clientOrigin ?? 'http://localhost:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", ...allowedOrigins],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      const requestHost = req.headers.host;
      let isSameHost = false;
      if (origin && requestHost) {
        try {
          isSameHost = new URL(origin).host === requestHost;
        } catch {
          isSameHost = false;
        }
      }

      if (
        !origin ||
        isSameHost ||
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin)
      ) {
        callback(null, { origin: true, credentials: false });
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`), { origin: false });
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  if (options?.ensureDatabaseConnection) {
    const ensureDb = options.ensureDatabaseConnection;
    app.use('/api/v1', (req, _res, next) => {
      if (req.path === '/rate-limit') {
        next();
        return;
      }
      if (req.path === '/health') {
        void Promise.race([
          ensureDb().catch(() => undefined),
          new Promise<void>((resolve) => {
            setTimeout(resolve, 2500);
          }),
        ]).then(() => next());
        return;
      }
      void ensureDb().then(() => next(), next);
    });
  }

  app.use(
    '/api/v1',
    createApiRouter({
      githubAdapter: options?.githubAdapter,
      workspaceService: options?.workspaceService,
    }),
  );

  app.use('/api', notFoundHandler);

  if (options?.staticDir) {
    const indexHtmlPath = path.join(options.staticDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(options.staticDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
