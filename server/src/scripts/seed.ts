import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { loadEnv } from '../config/env.js';
import { OBJECTIVE_METRIC_META } from '../domain/provenance.js';
import {
  DeliveryObjectiveModel,
  RepositoryIntelModel,
  RepositoryModel,
  SyncSnapshotModel,
} from '../models/index.js';
import {
  buildBaselineSyncSnapshotPayload,
  bulkUpsertEnrichments,
  bulkUpsertPullRequests,
  bulkUpsertReleases,
  toRepositoryMetadataFields,
  toRepositoryRecord,
} from '../services/repositoryPersistence.js';
import type { PreseededRepoSnapshot } from './capturePreseededSnapshots.js';

export async function seedPreseededRepositories(snapshotsPath?: string): Promise<number> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const distSeedPath = path.resolve(__dirname, '../seeds/preseededSnapshots.json');
  const srcFallbackPath = path.resolve(__dirname, '../../src/seeds/preseededSnapshots.json');
  const resolvedPath =
    snapshotsPath ?? (fsSync.existsSync(distSeedPath) ? distSeedPath : srcFallbackPath);

  const rawJson = await fs.readFile(resolvedPath, 'utf8');
  const snapshots: PreseededRepoSnapshot[] = JSON.parse(rawJson);

  let seededCount = 0;

  for (const snap of snapshots) {
    const capturedAt = new Date(snap.capturedAt);
    const repoDoc = await RepositoryModel.findOneAndUpdate(
      { fullName: snap.metadata.fullName.toLowerCase() },
      {
        $set: {
          owner: snap.metadata.owner,
          name: snap.metadata.name,
          ...toRepositoryMetadataFields(snap.metadata),
          languages: snap.languages ?? [],
          profileType: snap.profile.profileType,
          profileLabel: snap.profile.profileLabel,
          profileContext: snap.profile.profileContext,
          coreQuestion: snap.profile.coreQuestion,
          syncStatus: 'synced',
          enrichmentStatus: snap.enrichments.length > 0 ? 'complete' : 'none',
          enrichmentNote: null,
          isPreseeded: true,
          lastSyncedAt: capturedAt,
          snapshotCapturedAt: capturedAt,
          lastSyncError: null,
        },
      },
      { upsert: true, new: true, runValidators: true },
    );

    await bulkUpsertPullRequests(repoDoc._id, snap.pullRequests);
    await bulkUpsertEnrichments(repoDoc._id, snap.enrichments, capturedAt);
    await bulkUpsertReleases(repoDoc._id, snap.releases);

    for (const obj of snap.profile.defaultObjectives) {
      const meta = OBJECTIVE_METRIC_META[obj.metricKey];
      await DeliveryObjectiveModel.updateOne(
        { repositoryId: repoDoc._id, metricKey: obj.metricKey },
        {
          $setOnInsert: {
            label: obj.label || meta.defaultLabel,
            targetValue: obj.targetValue,
            comparator: obj.comparator || meta.defaultComparator,
            notes: obj.notes,
          },
        },
        { upsert: true },
      );
    }

    if (snap.extendedIntel) {
      await RepositoryIntelModel.findOneAndUpdate(
        { repositoryId: repoDoc._id },
        {
          $set: {
            openPrs: snap.extendedIntel.openPrs ?? null,
            verification: snap.extendedIntel.verification ?? null,
            contributorsAndIssues: snap.extendedIntel.contributorsAndIssues ?? null,
          },
        },
        { upsert: true },
      );
    }

    const existingSnapshotsCount = await SyncSnapshotModel.countDocuments({
      repositoryId: repoDoc._id,
    });
    if (existingSnapshotsCount === 0) {
      await SyncSnapshotModel.create({
        repositoryId: repoDoc._id,
        ...buildBaselineSyncSnapshotPayload(
          toRepositoryRecord(repoDoc),
          snap.pullRequests,
          snap.enrichments,
          snap.releases,
          [],
          [],
          snap.extendedIntel ?? null,
          capturedAt,
          'Preseeded baseline snapshot',
        ),
      });
    }

    seededCount += 1;
  }

  return seededCount;
}

async function main(): Promise<void> {
  const env = loadEnv();
  await mongoose.connect(env.MONGODB_URI);
  try {
    const count = await seedPreseededRepositories();
    console.log(`Seeded ${count} preseeded engineering profile repositories.`);
  } finally {
    await mongoose.disconnect();
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
