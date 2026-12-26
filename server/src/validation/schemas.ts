import { z } from 'zod';
import type { AnalyticsFilters, WindowFilter } from '../domain/types.js';

const WINDOW_DAYS_MAP: Record<'30' | '90' | '180' | '365' | 'all', WindowFilter> = {
  '30': 30,
  '90': 90,
  '180': 180,
  '365': 365,
  all: 'all',
};

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Must be a valid 24-character hex identifier');

export const registerRepositorySchema = z.object({
  repository: z
    .string()
    .trim()
    .min(3, 'Provide a GitHub owner/repo slug or repository URL')
    .max(250, 'Repository identifier is too long'),
  syncOnCreate: z.boolean().optional().default(true),
});

export const analyticsQuerySchema = z.object({
  windowDays: z.enum(['30', '90', '180', '365', 'all']).optional().default('90'),
  excludeBots: z.enum(['true', 'false']).optional().default('true'),
  tagStream: z.string().trim().min(1).max(120).optional().default('all'),
  includePrereleases: z.enum(['true', 'false']).optional().default('false'),
});

export function parseAnalyticsFilters(
  query: z.infer<typeof analyticsQuerySchema>,
): AnalyticsFilters {
  return {
    windowDays: WINDOW_DAYS_MAP[query.windowDays],
    excludeBots: query.excludeBots === 'true',
    tagStream: query.tagStream,
    includePrereleases: query.includePrereleases === 'true',
  };
}

const objectiveMetricKeySchema = z.enum([
  'median_pr_cycle_time_hours',
  'release_interval_days',
  'median_pr_size_lines',
  'ci_pass_rate_pct',
  'top_contributor_share_pct',
]);

export const intelRefreshSchema = z.object({
  scope: z
    .enum(['header', 'flow', 'verification', 'contributors', 'all'])
    .optional()
    .default('all'),
  force: z.boolean().optional().default(false),
});

export const createObjectiveSchema = z.object({
  metricKey: objectiveMetricKeySchema,
  label: z.string().trim().min(1).max(120).optional(),
  targetValue: z.number().finite().positive('Target value must be greater than zero'),
  comparator: z.enum(['lte', 'gte']).optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateObjectiveSchema = z
  .object({
    label: z.string().trim().min(1).max(120).optional(),
    targetValue: z.number().finite().positive('Target value must be greater than zero').optional(),
    comparator: z.enum(['lte', 'gte']).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update an objective',
  });

export const releaseIdParamSchema = z.coerce
  .number()
  .int()
  .positive('Release ID must be a positive integer');

export const upsertReleaseAnnotationSchema = z.object({
  classification: z.enum(['Normal', 'Hotfix', 'Rollback', 'Investigation']),
  note: z.string().trim().max(1000).optional().default(''),
  updatedBy: z.string().trim().min(1).max(80).optional().default('Team'),
});
