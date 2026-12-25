import mongoose, { Schema, type Document } from 'mongoose';
import type { ReleaseClassification } from '../domain/types.js';

export interface ReleaseAnnotationDocument extends Document {
  repositoryId: mongoose.Types.ObjectId;
  githubReleaseId: number;
  tagName: string;
  classification: ReleaseClassification;
  note: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const releaseAnnotationSchema = new Schema<ReleaseAnnotationDocument>(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    githubReleaseId: { type: Number, required: true },
    tagName: { type: String, required: true },
    classification: {
      type: String,
      enum: ['Normal', 'Hotfix', 'Rollback', 'Investigation'],
      required: true,
    },
    note: { type: String, default: '', trim: true, maxlength: 1000 },
    updatedBy: { type: String, default: 'Team', trim: true, maxlength: 80 },
  },
  {
    timestamps: true,
    collection: 'release_annotations',
  },
);

releaseAnnotationSchema.index({ repositoryId: 1, githubReleaseId: 1 }, { unique: true });

export const ReleaseAnnotationModel = mongoose.model<ReleaseAnnotationDocument>(
  'ReleaseAnnotation',
  releaseAnnotationSchema,
);
