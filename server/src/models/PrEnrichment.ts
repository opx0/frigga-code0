import mongoose, { Schema, type Document } from 'mongoose';
import type { CheckRunSummary, CiStatus } from '../domain/types.js';

export interface PrEnrichmentDocument extends Document {
  repositoryId: mongoose.Types.ObjectId;
  prNumber: number;
  headSha: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  commitsCount: number | null;
  mergedByLogin: string | null;
  isSelfMerged: boolean | null;
  commentsCount: number | null;
  reviewCommentsCount: number | null;
  ciStatus: CiStatus;
  ciTotalCount: number;
  ciPassedCount: number;
  ciFailedCount: number;
  ciPendingCount: number;
  checkRuns: CheckRunSummary[];
  fetchStatus: 'complete' | 'partial' | 'failed';
  errorNote: string | null;
  enrichedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const checkRunSchema = new Schema(
  {
    name: { type: String, required: true },
    status: { type: String, required: true },
    conclusion: { type: String, default: null },
    htmlUrl: { type: String, default: null },
  },
  { _id: false },
);

const prEnrichmentSchema = new Schema<PrEnrichmentDocument>(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    prNumber: { type: Number, required: true },
    headSha: { type: String, default: null },
    additions: { type: Number, required: true, min: 0 },
    deletions: { type: Number, required: true, min: 0 },
    changedFiles: { type: Number, required: true, min: 0 },
    commitsCount: { type: Number, default: null },
    mergedByLogin: { type: String, default: null },
    isSelfMerged: { type: Boolean, default: null },
    commentsCount: { type: Number, default: null },
    reviewCommentsCount: { type: Number, default: null },
    ciStatus: {
      type: String,
      enum: ['pass', 'fail', 'pending', 'neutral', 'none', 'unknown'],
      default: 'none',
    },
    ciTotalCount: { type: Number, default: 0 },
    ciPassedCount: { type: Number, default: 0 },
    ciFailedCount: { type: Number, default: 0 },
    ciPendingCount: { type: Number, default: 0 },
    checkRuns: { type: [checkRunSchema], default: [] },
    fetchStatus: {
      type: String,
      enum: ['complete', 'partial', 'failed'],
      default: 'complete',
    },
    errorNote: { type: String, default: null },
    enrichedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    collection: 'pr_enrichments',
  },
);

prEnrichmentSchema.index({ repositoryId: 1, prNumber: 1 }, { unique: true });

export const PrEnrichmentModel = mongoose.model<PrEnrichmentDocument>('PrEnrichment', prEnrichmentSchema);
