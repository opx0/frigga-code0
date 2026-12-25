import mongoose, { Schema, type Document } from 'mongoose';

export interface ReleaseDocument extends Document {
  repositoryId: mongoose.Types.ObjectId;
  githubReleaseId: number;
  tagName: string;
  tagStream: string;
  name: string | null;
  body: string;
  htmlUrl: string;
  authorLogin: string | null;
  draft: boolean;
  prerelease: boolean;
  createdAtGh: Date;
  publishedAtGh: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const releaseSchema = new Schema<ReleaseDocument>(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    githubReleaseId: { type: Number, required: true },
    tagName: { type: String, required: true },
    tagStream: { type: String, required: true, default: 'core' },
    name: { type: String, default: null },
    body: { type: String, default: '' },
    htmlUrl: { type: String, required: true },
    authorLogin: { type: String, default: null },
    draft: { type: Boolean, default: false },
    prerelease: { type: Boolean, default: false },
    createdAtGh: { type: Date, required: true },
    publishedAtGh: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'releases',
  },
);

releaseSchema.index({ repositoryId: 1, githubReleaseId: 1 }, { unique: true });
releaseSchema.index({ repositoryId: 1, publishedAtGh: -1 });

export const ReleaseModel = mongoose.model<ReleaseDocument>('Release', releaseSchema);
