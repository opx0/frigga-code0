import mongoose, { Schema, type Document } from 'mongoose';
import type { ObjectiveComparator, ObjectiveMetricKey } from '../domain/types.js';

export interface DeliveryObjectiveDocument extends Document {
  repositoryId: mongoose.Types.ObjectId;
  metricKey: ObjectiveMetricKey;
  label: string;
  targetValue: number;
  comparator: ObjectiveComparator;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const deliveryObjectiveSchema = new Schema<DeliveryObjectiveDocument>(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    metricKey: {
      type: String,
      enum: [
        'median_pr_cycle_time_hours',
        'release_interval_days',
        'median_pr_size_lines',
        'ci_pass_rate_pct',
        'top_contributor_share_pct',
      ],
      required: true,
    },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    targetValue: { type: Number, required: true, min: 0.01 },
    comparator: {
      type: String,
      enum: ['lte', 'gte'],
      required: true,
    },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
  },
  {
    timestamps: true,
    collection: 'delivery_objectives',
  },
);

deliveryObjectiveSchema.index({ repositoryId: 1, metricKey: 1 }, { unique: true });

export const DeliveryObjectiveModel = mongoose.model<DeliveryObjectiveDocument>(
  'DeliveryObjective',
  deliveryObjectiveSchema,
);
