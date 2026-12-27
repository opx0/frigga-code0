import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
import { parseHttpListenTarget } from '../config/env.js';
import {
  DeliveryObjectiveModel,
  PrEnrichmentModel,
  PullRequestModel,
  ReleaseAnnotationModel,
  ReleaseModel,
  RepositoryIntelModel,
  RepositoryModel,
  SyncSnapshotModel,
} from '../models/index.js';
import { GitHubAdapterService } from '../services/GitHubAdapterService.js';
import { WorkspaceCrudService } from '../services/WorkspaceCrudService.js';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'x-ratelimit-limit': '60',
      'x-ratelimit-remaining': '45',
      'x-ratelimit-used': '15',
      'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600),
      'x-ratelimit-resource': 'core',
      ...headers,
    },
  });
}

function makeMockGitHubFetch(options?: {
  use304OnSecondCall?: boolean;
  failEnrichmentAfterCount?: number;
  prCount?: number;
  isFork?: boolean;
  paginationRecovery?: boolean;
}) {
  const prCount = options?.prCount ?? 18;
  let metaCalls = 0;
  let prCalls = 0;
  let relCalls = 0;
  let detailCalls = 0;
  let closedPrPage1Calls = 0;

  const buildClosedPrItems = (numbers: number[], baseMs: number) =>
    numbers.map((num) => {
      const mergedAt = new Date(baseMs - (prCount - num) * 86_400_000);
      const createdAt = new Date(mergedAt.getTime() - (num + 2) * 3_600_000);
      return {
        number: num,
        title: num === 1 ? 'Revert "bad change"' : `feat: widget update #${num}`,
        state: 'closed',
        user: { login: num === 2 ? 'dependabot[bot]' : 'alice', type: num === 2 ? 'Bot' : 'User' },
        html_url: `https://github.com/acme/widgets/pull/${num}`,
        created_at: createdAt.toISOString(),
        updated_at: mergedAt.toISOString(),
        closed_at: mergedAt.toISOString(),
        merged_at: mergedAt.toISOString(),
        head: { sha: `sha-${num}`, ref: `feat-${num}` },
        base: { ref: 'main' },
        labels: [{ name: 'enhancement' }],
      };
    });

  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = new URL(url);
    const ifNoneMatch = new Headers(init?.headers).get('If-None-Match');

    if (parsed.pathname === '/rate_limit') {
      return jsonResponse({
        resources: {
          core: { limit: 60, remaining: 45, used: 15, reset: Math.floor(Date.now() / 1000) + 3600 },
        },
      });
    }

    if (parsed.pathname === '/repos/acme/widgets') {
      metaCalls += 1;
      if (options?.use304OnSecondCall && metaCalls > 1 && ifNoneMatch === '"repo-etag-1"') {
        return new Response(null, { status: 304, headers: { etag: '"repo-etag-1"' } });
      }
      return jsonResponse(
        {
          owner: { login: 'acme' },
          name: 'widgets',
          full_name: 'acme/widgets',
          html_url: 'https://github.com/acme/widgets',
          description: 'Widget toolkit',
          default_branch: 'main',
          language: 'TypeScript',
          homepage: 'https://widgets.example.com',
          license: { spdx_id: 'MIT', name: 'MIT License' },
          topics: ['tooling', 'vite'],
          stargazers_count: 1420,
          forks_count: 88,
          open_issues_count: 12,
          size: 4200,
          archived: false,
          fork: Boolean(options?.isFork),
          created_at: '2024-01-15T00:00:00Z',
          pushed_at: '2026-12-26T10:00:00Z',
        },
        200,
        { etag: '"repo-etag-1"' },
      );
    }

    if (parsed.pathname === '/repos/acme/widgets/languages') {
      return jsonResponse({ TypeScript: 91000, JavaScript: 6000, CSS: 3000 });
    }

    if (parsed.pathname === '/repos/acme/widgets/actions/workflows') {
      return jsonResponse({
        workflows: [
          {
            id: 10,
            name: 'CI',
            state: 'active',
            path: '.github/workflows/ci.yml',
            html_url: 'https://github.com/acme/widgets/actions/workflows/ci.yml',
          },
        ],
      });
    }

    if (parsed.pathname === '/repos/acme/widgets/actions/runs') {
      return jsonResponse({
        workflow_runs: [
          {
            id: 500,
            name: 'CI',
            status: 'completed',
            conclusion: 'success',
            run_started_at: '2026-12-26T10:00:00Z',
            updated_at: '2026-12-26T10:02:00Z',
            created_at: '2026-12-26T10:00:00Z',
            html_url: 'https://github.com/acme/widgets/actions/runs/500',
          },
        ],
      });
    }

    if (parsed.pathname === '/repos/acme/widgets/contents/.github/CODEOWNERS') {
      return jsonResponse({ name: 'CODEOWNERS', path: '.github/CODEOWNERS' });
    }

    if (parsed.pathname === '/repos/acme/widgets/branches/main') {
      return jsonResponse({ name: 'main', protected: true });
    }

    if (parsed.pathname === '/repos/acme/widgets/contributors') {
      return jsonResponse([
        { login: 'alice', avatar_url: null, html_url: 'https://github.com/alice', contributions: 70, type: 'User' },
        { login: 'bob', avatar_url: null, html_url: 'https://github.com/bob', contributions: 30, type: 'User' },
      ]);
    }

    if (parsed.pathname === '/repos/acme/widgets/stats/participation') {
      return jsonResponse({
        all: Array.from({ length: 52 }, () => 10),
        owner: Array.from({ length: 52 }, () => 6),
      });
    }

    if (parsed.pathname === '/repos/acme/widgets/issues') {
      const state = parsed.searchParams.get('state');
      if (state === 'open') {
        return jsonResponse([
          {
            number: 99,
            title: 'Bug in build pipeline',
            user: { login: 'carol' },
            created_at: '2026-12-01T00:00:00Z',
            labels: [{ name: 'bug' }],
            comments: 3,
            html_url: 'https://github.com/acme/widgets/issues/99',
          },
          {
            number: 100,
            title: 'PR disguised as issue',
            user: { login: 'alice' },
            created_at: '2026-12-20T00:00:00Z',
            labels: [],
            comments: 0,
            html_url: 'https://github.com/acme/widgets/pull/100',
            pull_request: { url: 'x' },
          },
        ]);
      }
      return jsonResponse([
        {
          number: 98,
          title: 'Resolved issue',
          user: { login: 'bob' },
          created_at: '2026-12-10T00:00:00Z',
          closed_at: '2026-12-11T00:00:00Z',
          labels: [],
          comments: 1,
          html_url: 'https://github.com/acme/widgets/issues/98',
        },
      ]);
    }

    if (parsed.pathname === '/repos/acme/widgets/pulls') {
      const state = parsed.searchParams.get('state');
      if (state === 'open') {
        return jsonResponse([
          {
            number: 201,
            title: 'wip: draft refactor',
            user: { login: 'alice', type: 'User' },
            draft: true,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-02T00:00:00Z',
            labels: [],
            html_url: 'https://github.com/acme/widgets/pull/201',
          },
        ]);
      }
      if (options?.paginationRecovery) {
        const page = Number(parsed.searchParams.get('page') ?? '1');
        const baseMs = new Date('2026-12-26T12:00:00Z').getTime();
        if (page === 1) {
          closedPrPage1Calls += 1;
          const items = buildClosedPrItems(
            Array.from({ length: 100 }, (_, idx) => 102 - idx),
            baseMs,
          );
          const firstAttempt = closedPrPage1Calls === 1;
          return jsonResponse(items, 200, {
            etag: firstAttempt ? '"pr-etag-partial"' : '"pr-etag-complete"',
            link: '<https://api.github.com/repos/acme/widgets/pulls?state=closed&per_page=100&page=2>; rel="next"',
            'x-ratelimit-remaining': firstAttempt ? '4' : '45',
          });
        }
        if (page === 2) {
          return jsonResponse(buildClosedPrItems([2, 1], baseMs), 200, {
            'x-ratelimit-remaining': '44',
          });
        }
      }

      prCalls += 1;
      if (options?.use304OnSecondCall && prCalls > 1 && ifNoneMatch === '"pr-etag-1"') {
        return new Response(null, { status: 304, headers: { etag: '"pr-etag-1"' } });
      }
      const baseMs = new Date('2026-12-26T12:00:00Z').getTime();
      const items = buildClosedPrItems(
        Array.from({ length: prCount }, (_, idx) => prCount - idx),
        baseMs,
      );
      return jsonResponse(items, 200, { etag: '"pr-etag-1"' });
    }

    if (parsed.pathname === '/repos/acme/widgets/releases') {
      relCalls += 1;
      if (options?.use304OnSecondCall && relCalls > 1 && ifNoneMatch === '"rel-etag-1"') {
        return new Response(null, { status: 304, headers: { etag: '"rel-etag-1"' } });
      }
      return jsonResponse(
        [
          {
            id: 9001,
            tag_name: 'v1.0.0',
            name: 'Release 1.0.0',
            body: 'Initial release notes',
            html_url: 'https://github.com/acme/widgets/releases/tag/v1.0.0',
            author: { login: 'alice' },
            draft: false,
            prerelease: false,
            created_at: '2026-12-10T00:00:00Z',
            published_at: '2026-12-10T00:00:00Z',
          },
          {
            id: 9002,
            tag_name: 'v1.1.0',
            name: 'Release 1.1.0',
            body: 'Minor improvements',
            html_url: 'https://github.com/acme/widgets/releases/tag/v1.1.0',
            author: { login: 'alice' },
            draft: false,
            prerelease: false,
            created_at: '2026-12-20T00:00:00Z',
            published_at: '2026-12-20T00:00:00Z',
          },
        ],
        200,
        { etag: '"rel-etag-1"' },
      );
    }

    const prDetailMatch = parsed.pathname.match(/^\/repos\/acme\/widgets\/pulls\/(\d+)$/);
    if (prDetailMatch) {
      detailCalls += 1;
      if (
        options?.failEnrichmentAfterCount !== undefined &&
        detailCalls > options.failEnrichmentAfterCount
      ) {
        return jsonResponse(
          { message: 'API rate limit exceeded' },
          403,
          { 'x-ratelimit-remaining': '0' },
        );
      }
      const num = Number(prDetailMatch[1]);
      const authorLogin = num === 2 ? 'dependabot[bot]' : 'alice';
      return jsonResponse({
        number: num,
        user: { login: authorLogin, type: num === 2 ? 'Bot' : 'User' },
        merged_by: { login: num % 2 === 0 ? 'bob' : 'alice', type: 'User' },
        additions: 40 + num,
        deletions: 10,
        changed_files: 3,
        commits: 2,
        comments: num % 3 === 0 ? 2 : 0,
        review_comments: num % 4 === 0 ? 1 : 0,
        head: { sha: `sha-${num}` },
      });
    }

    const checkRunMatch = parsed.pathname.match(
      /^\/repos\/acme\/widgets\/commits\/([^/]+)\/check-runs$/,
    );
    if (checkRunMatch) {
      return jsonResponse({
        total_count: 2,
        check_runs: [
          {
            name: 'unit-tests',
            status: 'completed',
            conclusion: 'success',
            html_url: 'https://github.com/acme/widgets/runs/1',
          },
          {
            name: 'lint',
            status: 'completed',
            conclusion: 'success',
            html_url: 'https://github.com/acme/widgets/runs/2',
          },
        ],
      });
    }

    return jsonResponse({ message: 'Not Found' }, 404);
  };
}

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    RepositoryModel.deleteMany({}),
    PullRequestModel.deleteMany({}),
    PrEnrichmentModel.deleteMany({}),
    ReleaseModel.deleteMany({}),
    ReleaseAnnotationModel.deleteMany({}),
    DeliveryObjectiveModel.deleteMany({}),
    RepositoryIntelModel.deleteMany({}),
    SyncSnapshotModel.deleteMany({}),
  ]);
});

describe('ShipTrace API & Persistence Integration', () => {
  it('supports health check, Zod validation errors, malformed IDs, and 404s', async () => {
    const app = createApp({
      githubAdapter: new GitHubAdapterService({ fetchImpl: makeMockGitHubFetch() }),
    });

    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.database).toBe('connected');

    const rateLimitRes = await request(app).get('/api/v1/rate-limit');
    expect(rateLimitRes.status).toBe(200);
    expect(rateLimitRes.body.ok).toBe(true);
    expect(rateLimitRes.body.data.rateLimit).toMatchObject({
      limit: 60,
      remaining: 45,
      used: 15,
      resource: 'core',
    });

    const badPayload = await request(app).post('/api/v1/repositories').send({ repository: 'a' });
    expect(badPayload.status).toBe(400);
    expect(badPayload.body.ok).toBe(false);
    expect(badPayload.body.error.code).toBe('VALIDATION_ERROR');

    const malformedId = await request(app).get('/api/v1/repositories/not-a-valid-id/analytics');
    expect(malformedId.status).toBe(400);
    expect(malformedId.body.error.code).toBe('VALIDATION_ERROR');

    const missingRepo = await request(app).get(
      '/api/v1/repositories/507f1f77bcf86cd799439011/analytics',
    );
    expect(missingRepo.status).toBe(404);
    expect(missingRepo.body.error.code).toBe('NOT_FOUND');
  });

  it('registers, syncs idempotently with ETag 304, caps enrichment at 15 PRs, manages CRUD, and cascades delete', async () => {
    const adapter = new GitHubAdapterService({
      fetchImpl: makeMockGitHubFetch({ use304OnSecondCall: true, prCount: 18 }),
    });
    const workspace = new WorkspaceCrudService(adapter);
    const app = createApp({ githubAdapter: adapter, workspaceService: workspace });

    const createRes = await request(app)
      .post('/api/v1/repositories')
      .send({ repository: 'https://github.com/acme/widgets' });
    expect(createRes.status).toBe(201);
    const repoId: string = createRes.body.data.repository.id;
    expect(createRes.body.data.repository.fullName).toBe('acme/widgets');
    expect(createRes.body.data.syncSummary.pullRequestsEnriched).toBe(15);

    const dupRes = await request(app)
      .post('/api/v1/repositories')
      .send({ repository: 'acme/widgets' });
    expect(dupRes.status).toBe(409);

    const objRes = await request(app)
      .post(`/api/v1/repositories/${repoId}/objectives`)
      .send({
        metricKey: 'median_pr_cycle_time_hours',
        targetValue: 20,
        notes: 'Keep reviews within 20 hours',
      });
    expect(objRes.status).toBe(201);
    const objectiveId: string = objRes.body.data.objective.id;

    const badObjRes = await request(app)
      .post(`/api/v1/repositories/${repoId}/objectives`)
      .send({ metricKey: 'median_pr_cycle_time_hours', targetValue: -5 });
    expect(badObjRes.status).toBe(400);

    const dupObjRes = await request(app)
      .post(`/api/v1/repositories/${repoId}/objectives`)
      .send({ metricKey: 'median_pr_cycle_time_hours', targetValue: 10 });
    expect(dupObjRes.status).toBe(409);

    const annRes = await request(app)
      .put(`/api/v1/repositories/${repoId}/releases/9002/annotation`)
      .send({
        classification: 'Hotfix',
        note: 'Patched edge config',
        updatedBy: 'Release Lead',
      });
    expect(annRes.status).toBe(200);
    expect(annRes.body.data.annotation.classification).toBe('Hotfix');

    const resyncRes = await request(app).post(`/api/v1/repositories/${repoId}/sync`).send({});
    expect(resyncRes.status).toBe(200);
    expect(resyncRes.body.data.syncSummary.prsNotModified).toBe(true);
    expect(resyncRes.body.data.syncSummary.releasesNotModified).toBe(true);
    expect(resyncRes.body.data.syncSummary.pullRequestsEnriched).toBe(0);

    expect(await PullRequestModel.countDocuments({ repositoryId: repoId })).toBe(18);
    expect(await PrEnrichmentModel.countDocuments({ repositoryId: repoId })).toBe(15);
    expect(await ReleaseModel.countDocuments({ repositoryId: repoId })).toBe(2);
    const persistedAnn = await ReleaseAnnotationModel.findOne({
      repositoryId: repoId,
      githubReleaseId: 9002,
    });
    expect(persistedAnn?.classification).toBe('Hotfix');

    const analytics1 = await request(app).get(
      `/api/v1/repositories/${repoId}/analytics?windowDays=90&excludeBots=true`,
    );
    expect(analytics1.status).toBe(200);
    expect(analytics1.body.data.metrics.correctiveAnnotatedReleases.value).toBe(1);
    expect(analytics1.body.data.metrics.selfMergedPrRatePct.status).toBe('ok');
    expect(analytics1.body.data.metrics.uncommentedMergeRatePct.status).toBe('ok');
    expect(analytics1.body.data.distributions.busFactor).toMatchObject({
      windowPrBusFactor: 1,
      windowActiveAuthorCount: 1,
      top1AuthorLogin: 'alice',
      top1AuthorSharePct: 100,
    });
    expect(analytics1.body.data.objectives[0].status).toBe('pass');
    expect(analytics1.body.data.metrics.deploymentReworkRate.status).toBe('unavailable');

    const patchObj = await request(app)
      .patch(`/api/v1/repositories/${repoId}/objectives/${objectiveId}`)
      .send({ targetValue: 2 });
    expect(patchObj.status).toBe(200);

    const analytics2 = await request(app).get(`/api/v1/repositories/${repoId}/analytics`);
    expect(analytics2.body.data.objectives[0].status).toBe('breach');

    expect(
      (await request(app).delete(`/api/v1/repositories/${repoId}/objectives/${objectiveId}`)).status,
    ).toBe(200);
    expect(
      (await request(app).delete(`/api/v1/repositories/${repoId}/releases/9002/annotation`)).status,
    ).toBe(200);

    const delRepo = await request(app).delete(`/api/v1/repositories/${repoId}`);
    expect(delRepo.status).toBe(200);

    expect(await RepositoryModel.countDocuments({ _id: repoId })).toBe(0);
    expect(await PullRequestModel.countDocuments({ repositoryId: repoId })).toBe(0);
    expect(await PrEnrichmentModel.countDocuments({ repositoryId: repoId })).toBe(0);
    expect(await ReleaseModel.countDocuments({ repositoryId: repoId })).toBe(0);
    expect(await RepositoryIntelModel.countDocuments({ repositoryId: repoId })).toBe(0);
    expect(await SyncSnapshotModel.countDocuments({ repositoryId: repoId })).toBe(0);
  });

  it('refreshes lazy extended intel per tab, handles forks for community profile, and records sync history', async () => {
    const adapter = new GitHubAdapterService({
      fetchImpl: makeMockGitHubFetch({ isFork: true, prCount: 10 }),
    });
    const workspace = new WorkspaceCrudService(adapter);
    const app = createApp({ githubAdapter: adapter, workspaceService: workspace });

    const createRes = await request(app)
      .post('/api/v1/repositories')
      .send({ repository: 'acme/widgets' });
    expect(createRes.status).toBe(201);
    const repoId: string = createRes.body.data.repository.id;
    expect(createRes.body.data.repository.languages).toHaveLength(3);
    expect(createRes.body.data.repository.licenseName).toBe('MIT');

    const intelRes = await request(app)
      .post(`/api/v1/repositories/${repoId}/intel`)
      .send({ scope: 'all', force: true });
    expect(intelRes.status).toBe(200);
    expect(intelRes.body.data.extendedIntel.openPrs.totalOpenSampled).toBe(1);
    expect(intelRes.body.data.extendedIntel.verification.communityProfile.status).toBe('fork_na');
    expect(intelRes.body.data.extendedIntel.verification.codeowners.present).toBe(true);
    expect(intelRes.body.data.extendedIntel.contributorsAndIssues.top1SharePct).toBe(70);
    expect(intelRes.body.data.extendedIntel.contributorsAndIssues.issues.openSampledCount).toBe(1);

    const analyticsRes = await request(app).get(`/api/v1/repositories/${repoId}/analytics`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.syncSnapshots).toHaveLength(1);
    expect(analyticsRes.body.data.syncSnapshots[0]).toMatchObject({
      syncStatus: 'synced',
      enrichmentStatus: 'complete',
      mergedPrsCount: 9,
      releaseIntervalDays: 10,
      note: '10 PRs, 2 releases, 10 enriched',
    });
    expect(analyticsRes.body.data.metrics.topContributorSharePct.value).toBe(70);
    expect(analyticsRes.body.data.metrics.selfMergedPrRatePct.status).toBe('ok');
    expect(analyticsRes.body.data.distributions.busFactor).toMatchObject({
      windowPrBusFactor: 1,
      allTimeCommitBusFactor: 1,
      top1AuthorLogin: 'alice',
    });
  });

  it('isolates partial enrichment rate-limit errors without corrupting base PR or release snapshots', async () => {
    const adapter = new GitHubAdapterService({
      fetchImpl: makeMockGitHubFetch({ failEnrichmentAfterCount: 2, prCount: 10 }),
    });
    const workspace = new WorkspaceCrudService(adapter);
    const app = createApp({ githubAdapter: adapter, workspaceService: workspace });

    const createRes = await request(app)
      .post('/api/v1/repositories')
      .send({ repository: 'acme/widgets' });

    expect(createRes.status).toBe(201);
    const repo = createRes.body.data.repository;
    const syncSummary = createRes.body.data.syncSummary;

    expect(repo.syncStatus).toBe('partial');
    expect(repo.enrichmentStatus).toBe('rate_limited');
    expect(syncSummary.pullRequestsEnriched).toBe(2);

    expect(await PullRequestModel.countDocuments({ repositoryId: repo.id })).toBe(10);
    expect(await ReleaseModel.countDocuments({ repositoryId: repo.id })).toBe(2);
    expect(await PrEnrichmentModel.countDocuments({ repositoryId: repo.id })).toBe(2);

    const analytics = await request(app).get(`/api/v1/repositories/${repo.id}/analytics`);
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.metrics.medianPrCycleTimeHours.status).toBe('ok');
    expect(analytics.body.data.metrics.medianPrSizeLines.sampleSize).toBe(2);
  });

  it('keeps the prior ETag on truncated pagination and backfills missing PR pages on retry', async () => {
    const adapter = new GitHubAdapterService({
      fetchImpl: makeMockGitHubFetch({ paginationRecovery: true }),
    });
    const workspace = new WorkspaceCrudService(adapter);
    const app = createApp({ githubAdapter: adapter, workspaceService: workspace });

    const createRes = await request(app)
      .post('/api/v1/repositories')
      .send({ repository: 'acme/widgets' });
    expect(createRes.status).toBe(201);
    const repoId: string = createRes.body.data.repository.id;
    expect(createRes.body.data.repository.syncStatus).toBe('partial');
    expect(createRes.body.data.syncSummary.pullRequestsPaginationComplete).toBe(false);
    expect(createRes.body.data.syncSummary.releasesPaginationComplete).toBe(true);
    expect(createRes.body.data.repository.enrichmentNote).toContain('PR history incomplete');
    expect(await PullRequestModel.countDocuments({ repositoryId: repoId })).toBe(100);

    const afterFirstSync = await RepositoryModel.findById(repoId).lean();
    expect(afterFirstSync?.prEtag).toBeNull();

    const retryRes = await request(app)
      .post(`/api/v1/repositories/${repoId}/sync`)
      .send({});
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.syncSummary.syncStatus).toBe('synced');
    expect(retryRes.body.data.syncSummary.pullRequestsPaginationComplete).toBe(true);
    expect(await PullRequestModel.countDocuments({ repositoryId: repoId })).toBe(102);

    const afterRetry = await RepositoryModel.findById(repoId).lean();
    expect(afterRetry?.prEtag).toBe('"pr-etag-complete"');
  });

  it('serves static SPA assets in production mode while preserving JSON 404 for unknown /api routes', async () => {
    const tmpStaticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiptrace-static-'));
    try {
      fs.writeFileSync(
        path.join(tmpStaticDir, 'index.html'),
        '<!doctype html><html><body>ShipTrace SPA</body></html>',
      );
      const app = createApp({
        staticDir: tmpStaticDir,
        githubAdapter: new GitHubAdapterService({ fetchImpl: makeMockGitHubFetch() }),
      });

      const spaRes = await request(app).get('/');
      expect(spaRes.status).toBe(200);
      expect(spaRes.text).toContain('ShipTrace SPA');

      const fallbackRes = await request(app).get('/repositories/some-view');
      expect(fallbackRes.status).toBe(200);
      expect(fallbackRes.text).toContain('ShipTrace SPA');

      const unknownApiRes = await request(app).get('/api/v1/does-not-exist');
      expect(unknownApiRes.status).toBe(404);
      expect(unknownApiRes.body.ok).toBe(false);
      expect(unknownApiRes.body.error.code).toBe('ROUTE_NOT_FOUND');
    } finally {
      fs.rmSync(tmpStaticDir, { recursive: true, force: true });
    }
  });

  it('parses AWS_LAMBDA_HTTP_ENDPOINT targets and awaits ensureDatabaseConnection before data routes', async () => {
    expect(parseHttpListenTarget(undefined, 5000)).toEqual({ port: 5000 });
    expect(parseHttpListenTarget('127.0.0.1:8080', 5000)).toEqual({
      host: '127.0.0.1',
      port: 8080,
    });
    expect(parseHttpListenTarget('[::1]:9000', 5000)).toEqual({
      host: '::1',
      port: 9000,
    });
    expect(parseHttpListenTarget('bad-value', 5000)).toEqual({ port: 5000 });

    let connectAttempts = 0;
    const failingApp = createApp({
      ensureDatabaseConnection: async () => {
        connectAttempts += 1;
        throw new Error('Atlas unreachable');
      },
    });

    const healthRes = await request(failingApp).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.ok).toBe(true);
    expect(connectAttempts).toBe(1);

    const reposRes = await request(failingApp).get('/api/v1/repositories');
    expect(reposRes.status).toBe(500);
    expect(reposRes.body.ok).toBe(false);
    expect(connectAttempts).toBe(2);
  });
});
