import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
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
import type { PreseededRepoSnapshot } from '../scripts/capturePreseededSnapshots.js';
import { seedPreseededRepositories } from '../scripts/seed.js';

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

describe('Preseeded Snapshots Seeder', () => {
  it('seeds all three authentic profile repositories idempotently and serves valid analytics', async () => {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const seedPath = path.resolve(__dirname, '../seeds/preseededSnapshots.json');
    const rawSnapshots: PreseededRepoSnapshot[] = JSON.parse(await fs.readFile(seedPath, 'utf8'));

    const expectedCounts = {
      repos: rawSnapshots.length,
      prs: rawSnapshots.reduce((sum, snap) => sum + snap.pullRequests.length, 0),
      releases: rawSnapshots.reduce((sum, snap) => sum + snap.releases.length, 0),
      enrichments: rawSnapshots.reduce((sum, snap) => sum + snap.enrichments.length, 0),
      objectives: rawSnapshots.reduce((sum, snap) => sum + snap.profile.defaultObjectives.length, 0),
      intel: rawSnapshots.filter((snap) => Boolean(snap.extendedIntel)).length,
      snapshots: rawSnapshots.length,
    };

    expect(expectedCounts).toEqual({
      repos: 3,
      prs: 600,
      releases: 183,
      enrichments: 45,
      objectives: 6,
      intel: 3,
      snapshots: 3,
    });

    const firstCount = await seedPreseededRepositories(seedPath);
    expect(firstCount).toBe(expectedCounts.repos);

    const reposAfterFirst = await RepositoryModel.find().lean();
    expect(reposAfterFirst.map((r) => r.fullName).sort()).toEqual([
      'gelenmedya/rustyfiles',
      'nvdriver/nvdriver',
      'vitejs/vite',
    ]);

    expect(await PullRequestModel.countDocuments({})).toBe(expectedCounts.prs);
    expect(await ReleaseModel.countDocuments({})).toBe(expectedCounts.releases);
    expect(await PrEnrichmentModel.countDocuments({})).toBe(expectedCounts.enrichments);
    expect(await DeliveryObjectiveModel.countDocuments({})).toBe(expectedCounts.objectives);
    expect(await RepositoryIntelModel.countDocuments({})).toBe(expectedCounts.intel);
    expect(await SyncSnapshotModel.countDocuments({})).toBe(expectedCounts.snapshots);

    const secondCount = await seedPreseededRepositories(seedPath);
    expect(secondCount).toBe(expectedCounts.repos);
    expect(await RepositoryModel.countDocuments({})).toBe(expectedCounts.repos);
    expect(await PullRequestModel.countDocuments({})).toBe(expectedCounts.prs);
    expect(await ReleaseModel.countDocuments({})).toBe(expectedCounts.releases);
    expect(await PrEnrichmentModel.countDocuments({})).toBe(expectedCounts.enrichments);
    expect(await DeliveryObjectiveModel.countDocuments({})).toBe(expectedCounts.objectives);
    expect(await RepositoryIntelModel.countDocuments({})).toBe(expectedCounts.intel);
    expect(await SyncSnapshotModel.countDocuments({})).toBe(expectedCounts.snapshots);

    const app = createApp();
    const listRes = await request(app).get('/api/v1/repositories?windowDays=90');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.repositories).toHaveLength(3);

    for (const item of listRes.body.data.repositories) {
      const analyticsRes = await request(app).get(
        `/api/v1/repositories/${item.repository.id}/analytics?windowDays=90`,
      );
      expect(analyticsRes.status).toBe(200);
      expect(analyticsRes.body.data.metrics.medianPrCycleTimeHours.status).toBe('ok');
      expect(analyticsRes.body.data.metrics.selfMergedPrRatePct.status).toBe('ok');
      expect(analyticsRes.body.data.metrics.uncommentedMergeRatePct.status).toBe('ok');
      expect(analyticsRes.body.data.metrics.deploymentReworkRate.status).toBe('unavailable');
    }
  });
});
