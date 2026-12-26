import { Router, type NextFunction, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import { GitHubAdapterService } from '../services/GitHubAdapterService.js';
import { WorkspaceCrudService } from '../services/WorkspaceCrudService.js';
import {
  analyticsQuerySchema,
  createObjectiveSchema,
  intelRefreshSchema,
  objectIdSchema,
  parseAnalyticsFilters,
  registerRepositorySchema,
  releaseIdParamSchema,
  updateObjectiveSchema,
  upsertReleaseAnnotationSchema,
} from '../validation/schemas.js';

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch(next);
  };
}

export function createApiRouter(options?: {
  githubAdapter?: GitHubAdapterService;
  workspaceService?: WorkspaceCrudService;
}): Router {
  const router = Router();
  const githubAdapter = options?.githubAdapter ?? new GitHubAdapterService();
  const workspaceService =
    options?.workspaceService ?? new WorkspaceCrudService(githubAdapter);

  router.get('/health', (_req, res) => {
    const readyState = mongoose.connection.readyState;
    const dbStatus = readyState === 1 ? 'connected' : 'disconnected';
    res.status(200).json({
      ok: true,
      service: 'shiptrace-api',
      status: readyState === 1 ? 'healthy' : 'degraded',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  router.get(
    '/rate-limit',
    asyncHandler(async (_req, res) => {
      const rateLimit = await githubAdapter.fetchGlobalRateLimit();
      res.status(200).json({
        ok: true,
        data: {
          rateLimit,
        },
      });
    }),
  );

  router.get(
    '/repositories',
    asyncHandler(async (req, res) => {
      const parsedQuery = analyticsQuerySchema.parse(req.query);
      const filters = parseAnalyticsFilters(parsedQuery);
      const repositories = await workspaceService.listRepositories(filters);
      res.status(200).json({
        ok: true,
        data: {
          repositories,
        },
      });
    }),
  );

  router.post(
    '/repositories',
    asyncHandler(async (req, res) => {
      const payload = registerRepositorySchema.parse(req.body);
      const result = await workspaceService.registerRepository({
        identifier: payload.repository,
        syncOnCreate: payload.syncOnCreate,
      });
      res.status(201).json({
        ok: true,
        data: result,
      });
    }),
  );

  router.get(
    '/repositories/:id',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const repository = await workspaceService.getRepositoryById(id);
      res.status(200).json({
        ok: true,
        data: {
          repository,
        },
      });
    }),
  );

  router.post(
    '/repositories/:id/sync',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const syncSummary = await workspaceService.syncRepository(id);
      res.status(200).json({
        ok: true,
        data: {
          syncSummary,
        },
      });
    }),
  );

  router.post(
    '/repositories/:id/intel',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const payload = intelRefreshSchema.parse(req.body ?? {});
      const intelResult = await workspaceService.refreshRepositoryIntel(id, payload);
      res.status(200).json({
        ok: true,
        data: intelResult,
      });
    }),
  );

  router.delete(
    '/repositories/:id',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      await workspaceService.deleteRepository(id);
      res.status(200).json({
        ok: true,
        data: {
          deleted: true,
          id,
        },
      });
    }),
  );

  router.get(
    '/repositories/:id/analytics',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const parsedQuery = analyticsQuerySchema.parse(req.query);
      const filters = parseAnalyticsFilters(parsedQuery);
      const analytics = await workspaceService.getRepositoryAnalytics(id, filters);
      res.status(200).json({
        ok: true,
        data: analytics,
      });
    }),
  );

  router.get(
    '/repositories/:id/objectives',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const objectives = await workspaceService.listObjectives(id);
      res.status(200).json({
        ok: true,
        data: {
          objectives,
        },
      });
    }),
  );

  router.post(
    '/repositories/:id/objectives',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const payload = createObjectiveSchema.parse(req.body);
      const objective = await workspaceService.createObjective(id, payload);
      res.status(201).json({
        ok: true,
        data: {
          objective,
        },
      });
    }),
  );

  router.patch(
    '/repositories/:id/objectives/:objectiveId',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const objectiveId = objectIdSchema.parse(req.params.objectiveId);
      const payload = updateObjectiveSchema.parse(req.body);
      const objective = await workspaceService.updateObjective(id, objectiveId, payload);
      res.status(200).json({
        ok: true,
        data: {
          objective,
        },
      });
    }),
  );

  router.delete(
    '/repositories/:id/objectives/:objectiveId',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const objectiveId = objectIdSchema.parse(req.params.objectiveId);
      await workspaceService.deleteObjective(id, objectiveId);
      res.status(200).json({
        ok: true,
        data: {
          deleted: true,
          id: objectiveId,
        },
      });
    }),
  );

  router.get(
    '/repositories/:id/annotations',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const annotations = await workspaceService.listAnnotations(id);
      res.status(200).json({
        ok: true,
        data: {
          annotations,
        },
      });
    }),
  );

  router.put(
    '/repositories/:id/releases/:releaseId/annotation',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const releaseId = releaseIdParamSchema.parse(req.params.releaseId);
      const payload = upsertReleaseAnnotationSchema.parse(req.body);
      const annotation = await workspaceService.upsertReleaseAnnotation(id, releaseId, payload);
      res.status(200).json({
        ok: true,
        data: {
          annotation,
        },
      });
    }),
  );

  router.delete(
    '/repositories/:id/releases/:releaseId/annotation',
    asyncHandler(async (req, res) => {
      const id = objectIdSchema.parse(req.params.id);
      const releaseId = releaseIdParamSchema.parse(req.params.releaseId);
      await workspaceService.deleteReleaseAnnotation(id, releaseId);
      res.status(200).json({
        ok: true,
        data: {
          deleted: true,
          githubReleaseId: releaseId,
        },
      });
    }),
  );

  return router;
}
