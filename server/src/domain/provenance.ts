import type {
  AnalyticalArea,
  ObjectiveComparator,
  ObjectiveMetricKey,
  ProvenanceLabel,
} from './types.js';

interface MetricDefinition {
  readonly key: string;
  readonly label: string;
  readonly analyticalArea: AnalyticalArea;
  readonly unit: string;
  readonly provenance: ProvenanceLabel;
  readonly dataSource: string;
  readonly boundaryDefinition: string;
}

export const MEASUREMENT_DISTINCTIONS = [
  'GitHub release frequency is not production deployment frequency.',
  'PR cycle time is not end-to-end production change lead time.',
  'A reverted PR or commit is not proof of a failed production deployment.',
  'A manual hotfix annotation is not confirmed production deployment rework.',
  'Passing CI checks do not establish production reliability.',
] as const;

export const MIN_PR_SAMPLE_SIZE = 5;
export const MAX_ENRICHED_PRS = 15;

export const OBJECTIVE_METRIC_META: Record<
  ObjectiveMetricKey,
  { defaultLabel: string; defaultComparator: ObjectiveComparator; unit: string }
> = {
  median_pr_cycle_time_hours: {
    defaultLabel: 'Median PR Cycle Time',
    defaultComparator: 'lte',
    unit: 'hours',
  },
  release_interval_days: {
    defaultLabel: 'Median Release Interval',
    defaultComparator: 'lte',
    unit: 'days',
  },
  median_pr_size_lines: {
    defaultLabel: 'Median Sampled PR Size',
    defaultComparator: 'lte',
    unit: 'lines',
  },
  ci_pass_rate_pct: {
    defaultLabel: 'Sampled CI Check Pass Rate',
    defaultComparator: 'gte',
    unit: '%',
  },
  top_contributor_share_pct: {
    defaultLabel: 'Top-1 Contributor Bus Factor Share',
    defaultComparator: 'lte',
    unit: '%',
  },
};

export const METRIC_DEFINITIONS = {
  medianPrCycleTimeHours: {
    key: 'median_pr_cycle_time_hours',
    label: 'Median PR Cycle Time',
    analyticalArea: 'Delivery Velocity',
    unit: 'hours',
    provenance: 'Observed',
    dataSource: 'GitHub PR timestamps (created_at to merged_at on merged PRs)',
    boundaryDefinition:
      'PR cycle time measures repository review-to-merge duration only. It is not end-to-end production change lead time.',
  },
  p90PrCycleTimeHours: {
    key: 'p90_pr_cycle_time_hours',
    label: 'p90 PR Cycle Time',
    analyticalArea: 'Delivery Velocity',
    unit: 'hours',
    provenance: 'Observed',
    dataSource: '90th percentile PR review-to-merge duration across merged PRs in window',
    boundaryDefinition:
      'Captures worst-case review tail latency inside GitHub PRs, not downstream deployment delays.',
  },
  mergedPrThroughputPerWeek: {
    key: 'merged_pr_throughput_per_week',
    label: 'Merged PR Throughput',
    analyticalArea: 'Delivery Velocity',
    unit: 'PRs/week',
    provenance: 'Observed',
    dataSource: 'GitHub merged pull request counts across the active analysis window',
    boundaryDefinition:
      'Tracks merged repository pull requests per week, excluding unmerged closed PRs. Merge volume does not measure delivered business value or production stability.',
  },
  prRejectionRatePct: {
    key: 'pr_rejection_rate_pct',
    label: 'PR Rejection Rate',
    analyticalArea: 'Delivery Velocity',
    unit: '%',
    provenance: 'Observed',
    dataSource: 'Closed unmerged PRs divided by total closed PRs in window',
    boundaryDefinition:
      'Measures closed PRs left unmerged (superseded, duplicate, or declined), not defect severity.',
  },
  releaseIntervalDays: {
    key: 'release_interval_days',
    label: 'Median Release Interval',
    analyticalArea: 'Delivery Velocity',
    unit: 'days',
    provenance: 'Observed',
    dataSource: 'GitHub release publish dates grouped per monorepo tag stream',
    boundaryDefinition:
      'GitHub release frequency and tag intervals reflect repository packaging cadence, not production deployment frequency.',
  },
  rapidFollowUpReleases: {
    key: 'rapid_follow_up_releases',
    label: 'Rapid Follow-Up Releases (<24h)',
    analyticalArea: 'Corrective Activity',
    unit: 'releases',
    provenance: 'Heuristic / Annotated',
    dataSource: 'Successive releases within the same tag stream separated by ≤24 hours',
    boundaryDefinition:
      'Fast consecutive releases in one stream can signal hotfix follow-ups or batched backports, not confirmed production incidents.',
  },
  medianPrSizeLines: {
    key: 'median_pr_size_lines',
    label: 'Median Sampled PR Size',
    analyticalArea: 'Change Characteristics',
    unit: 'lines',
    provenance: 'Observed (Sampled)',
    dataSource: 'Individual PR detail enrichment capped to the latest 15 merged PRs',
    boundaryDefinition:
      'Median additions + deletions across up to 15 recently merged PRs. Sampled intentionally to respect unauthenticated GitHub REST quotas.',
  },
  medianAdditions: {
    key: 'median_additions',
    label: 'Median Line Additions',
    analyticalArea: 'Change Characteristics',
    unit: 'lines',
    provenance: 'Observed (Sampled)',
    dataSource: 'Individual PR detail enrichment capped to the latest 15 merged PRs',
    boundaryDefinition:
      'Median added lines in the enriched PR sample. Raw line volume does not measure complexity or risk by itself.',
  },
  medianDeletions: {
    key: 'median_deletions',
    label: 'Median Line Deletions',
    analyticalArea: 'Change Characteristics',
    unit: 'lines',
    provenance: 'Observed (Sampled)',
    dataSource: 'Individual PR detail enrichment capped to the latest 15 merged PRs',
    boundaryDefinition:
      'Median deleted lines in the enriched PR sample. Sampled across at most 15 recently merged PRs.',
  },
  medianChangedFiles: {
    key: 'median_changed_files',
    label: 'Median Changed Files',
    analyticalArea: 'Change Characteristics',
    unit: 'files',
    provenance: 'Observed (Sampled)',
    dataSource: 'Individual PR detail enrichment capped to the latest 15 merged PRs',
    boundaryDefinition:
      'Median number of modified files per enriched PR. Sampled across the latest up to 15 merged PRs.',
  },
  revertHeuristicPrs: {
    key: 'revert_heuristic_prs',
    label: 'Revert-Pattern PRs',
    analyticalArea: 'Corrective Activity',
    unit: 'PRs',
    provenance: 'Heuristic / Annotated',
    dataSource: 'Pattern matching across merged PR titles and head branch names',
    boundaryDefinition:
      'A reverted PR or commit is a corrective repository signal, not proof of a failed production deployment.',
  },
  correctiveAnnotatedReleases: {
    key: 'corrective_annotated_releases',
    label: 'Corrective Releases (Annotated)',
    analyticalArea: 'Corrective Activity',
    unit: 'releases',
    provenance: 'Heuristic / Annotated',
    dataSource: 'Team-managed release annotations (Hotfix, Rollback, Investigation)',
    boundaryDefinition:
      'A manual hotfix or rollback release annotation records team context in ShipTrace and is not confirmed production deployment rework.',
  },
  ciPassRatePct: {
    key: 'ci_pass_rate_pct',
    label: 'Sampled CI Check Pass Rate',
    analyticalArea: 'Verification Evidence',
    unit: '%',
    provenance: 'Observed / Annotated',
    dataSource: 'GitHub commit check runs on enriched PR head commits (latest up to 15 merged PRs)',
    boundaryDefinition:
      'Passing CI checks reflect pre-merge automated suite outcomes on the sampled head commits. They do not establish production reliability.',
  },
  selfMergedPrRatePct: {
    key: 'self_merged_pr_rate_pct',
    label: 'Sampled Self-Merged PR Rate',
    analyticalArea: 'Verification Evidence',
    unit: '%',
    provenance: 'Observed (Sampled)',
    dataSource: 'GitHub PR detail merged_by vs user.login across latest up to 15 merged PRs',
    boundaryDefinition:
      'Measures how often the PR author also clicked merge in the sampled window. Self-merging can reflect solo maintenance or merge-queue workflows, not necessarily unreviewed code.',
  },
  uncommentedMergeRatePct: {
    key: 'uncommented_merge_rate_pct',
    label: 'Zero-Comment Sampled Merges',
    analyticalArea: 'Verification Evidence',
    unit: '%',
    provenance: 'Observed (Sampled)',
    dataSource: 'GitHub PR detail comments + review_comments counts across latest up to 15 merged PRs',
    boundaryDefinition:
      'Share of sampled merged PRs with zero inline review comments and zero PR thread comments. Silent approvals without comments are still counted here.',
  },
  releaseDocumentationRatePct: {
    key: 'release_documentation_rate_pct',
    label: 'Documented / Annotated Releases',
    analyticalArea: 'Verification Evidence',
    unit: '%',
    provenance: 'Observed / Annotated',
    dataSource: 'GitHub release notes bodies combined with persistent team annotations',
    boundaryDefinition:
      'Measures whether releases carry release notes or team annotations for auditability, not runtime verification.',
  },
  topContributorSharePct: {
    key: 'top_contributor_share_pct',
    label: 'Top-1 Contributor Share',
    analyticalArea: 'Verification Evidence',
    unit: '%',
    provenance: 'Observed (Sampled)',
    dataSource: 'GitHub /contributors commit counts (top 30 contributors sampled)',
    boundaryDefinition:
      'Share of commits among top sampled contributors indicates maintainer concentration (bus factor), not organizational headcount.',
  },
  deploymentReworkRate: {
    key: 'deployment_rework_rate',
    label: 'Deployment Rework Rate',
    analyticalArea: 'Production Stability',
    unit: '%',
    provenance: 'Requires Deployment Telemetry',
    dataSource: 'Not connected to deployment pipelines or incident trackers',
    boundaryDefinition:
      'Explicitly unavailable. Measuring production deployment rework requires deployment pipeline and incident telemetry, never repository proxies.',
  },
  failedDeploymentRecoveryTime: {
    key: 'failed_deployment_recovery_time',
    label: 'Failed Deployment Recovery Time',
    analyticalArea: 'Production Stability',
    unit: 'hours',
    provenance: 'Requires Deployment Telemetry',
    dataSource: 'Not connected to deployment pipelines or incident trackers',
    boundaryDefinition:
      'Explicitly unavailable. Measuring recovery time requires production incident start and resolution timestamps from operational telemetry.',
  },
} as const satisfies Record<string, MetricDefinition>;
