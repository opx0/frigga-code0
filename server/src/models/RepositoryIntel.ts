import mongoose, { Schema, type Document } from 'mongoose';
import type {
  ContributorsAndIssuesIntel,
  OpenPrQueueIntel,
  VerificationIntel,
} from '../domain/types.js';

export interface RepositoryIntelDocument extends Document {
  repositoryId: mongoose.Types.ObjectId;
  openPrs: OpenPrQueueIntel | null;
  verification: VerificationIntel | null;
  contributorsAndIssues: ContributorsAndIssuesIntel | null;
  createdAt: Date;
  updatedAt: Date;
}

const repositoryIntelSchema = new Schema<RepositoryIntelDocument>(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      unique: true,
    },
    openPrs: { type: Schema.Types.Mixed, default: null },
    verification: { type: Schema.Types.Mixed, default: null },
    contributorsAndIssues: { type: Schema.Types.Mixed, default: null },
  },
  {
    timestamps: true,
    collection: 'repo_intels',
  },
);

export const RepositoryIntelModel = mongoose.model<RepositoryIntelDocument>(
  'RepositoryIntel',
  repositoryIntelSchema,
);
