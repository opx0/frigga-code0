import mongoose, { Schema, type Document } from 'mongoose';
import type { EnrichmentStatus, SyncStatus } from '../domain/types.js';

export interface SyncSnapshotDocument extends Document {
  repositoryId: mongoose.Types.ObjectId;
  capturedAt: Date;
  syncStatus: SyncStatus;
  enrichmentStatus: EnrichmentStatus;
  mergedPrsCount: number;
  medianCycleTimeHours: number | null;
  p90CycleTimeHours: number | null;
  medianPrSizeLines: number | null;
  ciPassRatePct: number | null;
  releaseIntervalDays: number | null;
  topContributorSharePct: number | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const syncSnapshotSchema = new Schema<SyncSnapshotDocument>(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    capturedAt: { type: Date, required: true, default: Date.now },
    syncStatus: {
      type: String,
      enum: ['never', 'synced', 'partial', 'rate_limited', 'error'],
      required: true,
    },
    enrichmentStatus: {
      type: String,
      enum: ['none', 'complete', 'partial', 'skipped', 'rate_limited'],
      required: true,
    },
    mergedPrsCount: { type: Number, required: true, default: 0 },
    medianCycleTimeHours: { type: Number, default: null },
    p90CycleTimeHours: { type: Number, default: null },
    medianPrSizeLines: { type: Number, default: null },
    ciPassRatePct: { type: Number, default: null },
    releaseIntervalDays: { type: Number, default: null },
    topContributorSharePct: { type: Number, default: null },
    note: { type: String, default: null },
  },
  {
    timestamps: true,
    collection: 'sync_snapshots',
  },
);

syncSnapshotSchema.index({ repositoryId: 1, capturedAt: -1 });

export const SyncSnapshotModel = mongoose.model<SyncSnapshotDocument>(
  'SyncSnapshot',
  syncSnapshotSchema,
);
