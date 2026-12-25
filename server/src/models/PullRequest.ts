import mongoose, { Schema, type Document } from 'mongoose';

export interface PullRequestDocument extends Document {
  repositoryId: mongoose.Types.ObjectId;
  number: number;
  title: string;
  state: 'open' | 'closed';
  authorLogin: string;
  authorType: string;
  isBot: boolean;
  htmlUrl: string;
  createdAtGh: Date;
  updatedAtGh: Date | null;
  closedAtGh: Date | null;
  mergedAtGh: Date | null;
  headSha: string | null;
  baseRef: string | null;
  headRef: string | null;
  labels: string[];
  cycleTimeHours: number | null;
  isRevertHeuristic: boolean;
  linkedPrNumbers: number[];
  createdAt: Date;
  updatedAt: Date;
}

const pullRequestSchema = new Schema<PullRequestDocument>(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    number: { type: Number, required: true },
    title: { type: String, required: true },
    state: {
      type: String,
      enum: ['open', 'closed'],
      required: true,
    },
    authorLogin: { type: String, required: true },
    authorType: { type: String, default: 'User' },
    isBot: { type: Boolean, default: false },
    htmlUrl: { type: String, required: true },
    createdAtGh: { type: Date, required: true },
    updatedAtGh: { type: Date, default: null },
    closedAtGh: { type: Date, default: null },
    mergedAtGh: { type: Date, default: null },
    headSha: { type: String, default: null },
    baseRef: { type: String, default: null },
    headRef: { type: String, default: null },
    labels: { type: [String], default: [] },
    cycleTimeHours: { type: Number, default: null },
    isRevertHeuristic: { type: Boolean, default: false },
    linkedPrNumbers: { type: [Number], default: [] },
  },
  {
    timestamps: true,
    collection: 'pull_requests',
  },
);

pullRequestSchema.index({ repositoryId: 1, number: 1 }, { unique: true });
pullRequestSchema.index({ repositoryId: 1, mergedAtGh: -1 });

export const PullRequestModel = mongoose.model<PullRequestDocument>('PullRequest', pullRequestSchema);
