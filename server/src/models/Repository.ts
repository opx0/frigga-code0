import mongoose, { Schema, type Document } from 'mongoose';
import type {
  EnrichmentStatus,
  LanguageSlice,
  ProfileType,
  RateLimitInfo,
  SyncStatus,
} from '../domain/types.js';

export interface RepositoryDocument extends Document {
  fullName: string;
  owner: string;
  name: string;
  htmlUrl: string;
  description: string | null;
  defaultBranch: string;
  language: string | null;
  homepage: string | null;
  licenseName: string | null;
  topics: string[];
  starsCount: number | null;
  forksCount: number | null;
  openIssuesCount: number | null;
  sizeKb: number | null;
  isArchived: boolean;
  isFork: boolean;
  createdAtGh: Date | null;
  pushedAtGh: Date | null;
  languages: LanguageSlice[];
  profileType: ProfileType;
  profileLabel: string;
  profileContext: string;
  coreQuestion: string;
  prEtag: string | null;
  releasesEtag: string | null;
  repoEtag: string | null;
  syncStatus: SyncStatus;
  enrichmentStatus: EnrichmentStatus;
  enrichmentNote: string | null;
  isPreseeded: boolean;
  lastSyncedAt: Date | null;
  snapshotCapturedAt: Date | null;
  lastSyncError: string | null;
  rateLimit: RateLimitInfo | null;
  createdAt: Date;
  updatedAt: Date;
}

const rateLimitSchema = new Schema(
  {
    limit: { type: Number, default: null },
    remaining: { type: Number, default: null },
    used: { type: Number, default: null },
    resetAt: { type: Date, default: null },
    resource: { type: String, default: null },
    lastCheckedAt: { type: Date, default: null },
  },
  { _id: false },
);

const languageSliceSchema = new Schema(
  {
    name: { type: String, required: true },
    bytes: { type: Number, required: true },
    pct: { type: Number, required: true },
  },
  { _id: false },
);

const repositorySchema = new Schema<RepositoryDocument>(
  {
    fullName: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    owner: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    htmlUrl: { type: String, required: true },
    description: { type: String, default: null },
    defaultBranch: { type: String, default: 'main' },
    language: { type: String, default: null },
    homepage: { type: String, default: null },
    licenseName: { type: String, default: null },
    topics: { type: [String], default: [] },
    starsCount: { type: Number, default: null },
    forksCount: { type: Number, default: null },
    openIssuesCount: { type: Number, default: null },
    sizeKb: { type: Number, default: null },
    isArchived: { type: Boolean, default: false },
    isFork: { type: Boolean, default: false },
    createdAtGh: { type: Date, default: null },
    pushedAtGh: { type: Date, default: null },
    languages: { type: [languageSliceSchema], default: [] },
    profileType: {
      type: String,
      enum: ['ecosystem', 'ai-assisted', 'hardware-sensitive', 'custom'],
      default: 'custom',
    },
    profileLabel: { type: String, default: 'Public Repository' },
    profileContext: { type: String, default: '' },
    coreQuestion: { type: String, default: '' },
    prEtag: { type: String, default: null },
    releasesEtag: { type: String, default: null },
    repoEtag: { type: String, default: null },
    syncStatus: {
      type: String,
      enum: ['never', 'synced', 'partial', 'rate_limited', 'error'],
      default: 'never',
    },
    enrichmentStatus: {
      type: String,
      enum: ['none', 'complete', 'partial', 'skipped', 'rate_limited'],
      default: 'none',
    },
    enrichmentNote: { type: String, default: null },
    isPreseeded: { type: Boolean, default: false },
    lastSyncedAt: { type: Date, default: null },
    snapshotCapturedAt: { type: Date, default: null },
    lastSyncError: { type: String, default: null },
    rateLimit: { type: rateLimitSchema, default: null },
  },
  {
    timestamps: true,
    collection: 'repositories',
  },
);

export const RepositoryModel = mongoose.model<RepositoryDocument>('Repository', repositorySchema);
