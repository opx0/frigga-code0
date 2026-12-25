export type ProfileType = 'ecosystem' | 'ai-assisted' | 'hardware-sensitive' | 'custom';

export type SyncStatus = 'never' | 'synced' | 'partial' | 'rate_limited' | 'error';

export type EnrichmentStatus = 'none' | 'complete' | 'partial' | 'skipped' | 'rate_limited';

export type AnalyticalArea =
  | 'Delivery Velocity'
  | 'Change Characteristics'
  | 'Corrective Activity'
  | 'Verification Evidence'
  | 'Production Stability';

export type ProvenanceLabel =
  | 'Observed'
  | 'Observed (Sampled)'
  | 'Heuristic / Annotated'
  | 'Observed / Annotated'
  | 'Requires Deployment Telemetry';

export type MetricStatus = 'ok' | 'insufficient_sample' | 'no_data' | 'unavailable';

export type ReleaseClassification = 'Normal' | 'Hotfix' | 'Rollback' | 'Investigation';

export type ObjectiveMetricKey =
  | 'median_pr_cycle_time_hours'
  | 'release_interval_days'
  | 'median_pr_size_lines'
  | 'ci_pass_rate_pct'
  | 'top_contributor_share_pct';

export type ObjectiveComparator = 'lte' | 'gte';

export type ObjectiveEvaluationStatus = 'pass' | 'breach' | 'insufficient_data';

export type WindowFilter = 30 | 90 | 180 | 365 | 'all';

export type TagStreamFilter = 'all' | (string & {});

export interface AnalyticsFilters {
  windowDays: WindowFilter;
  excludeBots: boolean;
  tagStream: TagStreamFilter;
  includePrereleases: boolean;
}

export interface RateLimitInfo {
  limit: number | null;
  remaining: number | null;
  used: number | null;
  resetAt: Date | string | null;
  resource: string | null;
  lastCheckedAt: Date | string | null;
}

export interface LanguageSlice {
  name: string;
  bytes: number;
  pct: number;
}

export interface RepositoryRecord {
  id: string;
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
  createdAtGh: Date | string | null;
  pushedAtGh: Date | string | null;
  languages: LanguageSlice[];
  profileType: ProfileType;
  profileLabel: string;
  profileContext: string;
  coreQuestion: string;
  syncStatus: SyncStatus;
  enrichmentStatus: EnrichmentStatus;
  enrichmentNote: string | null;
  isPreseeded: boolean;
  lastSyncedAt: Date | string | null;
  snapshotCapturedAt: Date | string | null;
  lastSyncError: string | null;
  rateLimit: RateLimitInfo | null;
}

export interface PullRequestInput {
  number: number;
  title: string;
  state: 'open' | 'closed';
  authorLogin: string;
  authorType: string;
  isBot?: boolean;
  htmlUrl: string;
  createdAtGh: Date | string;
  updatedAtGh?: Date | string | null;
  closedAtGh?: Date | string | null;
  mergedAtGh?: Date | string | null;
  headSha?: string | null;
  baseRef?: string | null;
  headRef?: string | null;
  labels?: string[];
  cycleTimeHours?: number | null;
  isRevertHeuristic?: boolean;
  linkedPrNumbers?: number[];
}

export interface CheckRunSummary {
  name: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string | null;
}

export type CiStatus = 'pass' | 'fail' | 'pending' | 'neutral' | 'none' | 'unknown';

export interface PrEnrichmentInput {
  prNumber: number;
  headSha?: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  commitsCount?: number | null;
  mergedByLogin?: string | null;
  isSelfMerged?: boolean | null;
  commentsCount?: number | null;
  reviewCommentsCount?: number | null;
  ciStatus: CiStatus;
  ciTotalCount: number;
  ciPassedCount: number;
  ciFailedCount: number;
  ciPendingCount: number;
  checkRuns: CheckRunSummary[];
  fetchStatus?: 'complete' | 'partial' | 'failed';
  errorNote?: string | null;
  enrichedAt?: Date | string | null;
}

export interface ReleaseInput {
  githubReleaseId: number;
  tagName: string;
  tagStream?: string;
  name?: string | null;
  body?: string | null;
  htmlUrl: string;
  authorLogin?: string | null;
  draft: boolean;
  prerelease: boolean;
  createdAtGh: Date | string;
  publishedAtGh?: Date | string | null;
}

export interface ReleaseAnnotationInput {
  id?: string;
  githubReleaseId: number;
  tagName: string;
  classification: ReleaseClassification;
  note: string;
  updatedBy?: string | null;
  updatedAt?: Date | string | null;
}

export interface DeliveryObjectiveInput {
  id: string;
  metricKey: ObjectiveMetricKey;
  label: string;
  targetValue: number;
  comparator: ObjectiveComparator;
  notes?: string | null;
}

export interface ProvenancedMetric<T = number | null> {
  key: string;
  label: string;
  analyticalArea: AnalyticalArea;
  value: T;
  displayValue: string;
  unit: string;
  sampleSize: number;
  status: MetricStatus;
  statusReason?: string;
  provenance: ProvenanceLabel;
  dataSource: string;
  boundaryDefinition: string;
  evidenceType: 'pull_requests' | 'releases' | 'none';
  evidenceIds: number[];
}

export interface SizeBucketSummary {
  bucket: 'XS' | 'S' | 'M' | 'L' | 'XL';
  label: string;
  range: string;
  count: number;
  prNumbers: number[];
}

export interface VelocityTimelinePoint {
  weekStart: string;
  mergedCount: number;
  medianCycleTimeHours: number | null;
  prNumbers: number[];
}

export interface TagStreamSummary {
  stream: string;
  releaseCount: number;
  intervalCount: number;
  medianIntervalDays: number | null;
  latestTag: string | null;
  latestPublishedAt: string | null;
}

export interface ActivePrAuthorSummary {
  login: string;
  prCount: number;
  sharePct: number;
  isBot: boolean;
}

export interface LatestReleaseSummary {
  tagName: string;
  tagStream: string;
  publishedAtGh: string;
  daysSinceRelease: number;
}

export interface MomentumDelta {
  previousValue: number | null;
  absoluteDelta: number | null;
  percentDelta: number | null;
  previousSampleSize: number;
  windowLabel: string;
  direction: 'improved' | 'regressed' | 'flat' | 'insufficient';
}

export interface BusFactorSummary {
  windowPrBusFactor: number | null;
  windowActiveAuthorCount: number;
  allTimeCommitBusFactor: number | null;
  top1AuthorLogin: string | null;
  top1AuthorSharePct: number | null;
}

export interface EvaluatedObjective {
  id: string;
  metricKey: ObjectiveMetricKey;
  label: string;
  targetValue: number;
  comparator: ObjectiveComparator;
  unit: string;
  actualValue: number | null;
  status: ObjectiveEvaluationStatus;
  delta: number | null;
  sampleSize: number;
  notes: string | null;
}

export interface EnrichedPrEvidence {
  number: number;
  title: string;
  authorLogin: string;
  authorType: string;
  isBot: boolean;
  htmlUrl: string;
  createdAtGh: string;
  mergedAtGh: string | null;
  cycleTimeHours: number | null;
  isRevertHeuristic: boolean;
  linkedPrNumbers: number[];
  labels: string[];
  enrichment: {
    additions: number;
    deletions: number;
    totalLines: number;
    changedFiles: number;
    mergedByLogin?: string | null;
    isSelfMerged?: boolean | null;
    commentsCount?: number | null;
    reviewCommentsCount?: number | null;
    ciStatus: CiStatus;
    ciTotalCount: number;
    ciPassedCount: number;
    ciFailedCount: number;
    ciPendingCount: number;
    checkRuns: CheckRunSummary[];
  } | null;
}

export interface ReleaseEvidence {
  githubReleaseId: number;
  tagName: string;
  tagStream: string;
  name: string | null;
  bodyPreview: string;
  hasReleaseNotes: boolean;
  htmlUrl: string;
  prerelease: boolean;
  publishedAtGh: string;
  intervalDaysFromPrevious: number | null;
  intervalHoursFromPrevious?: number | null;
  isRapidFollowUp?: boolean;
  annotation: {
    id?: string;
    classification: ReleaseClassification;
    note: string;
    updatedBy?: string | null;
    updatedAt?: string | null;
  } | null;
}

export type IntelSectionStatus = 'ok' | 'partial' | 'rate_limited' | 'unavailable';

export interface OpenPullRequestItem {
  number: number;
  title: string;
  authorLogin: string;
  isBot: boolean;
  draft: boolean;
  createdAtGh: string;
  updatedAtGh: string;
  ageDays: number;
  labels: string[];
  htmlUrl: string;
}

export interface OpenPrQueueIntel {
  fetchedAt: string | null;
  status: IntelSectionStatus;
  errorNote: string | null;
  totalOpenSampled: number;
  draftCount: number;
  readyCount: number;
  medianAgeDays: number | null;
  staleCount: number;
  items: OpenPullRequestItem[];
}

export interface WorkflowSummary {
  id: number;
  name: string;
  state: string;
  path: string;
  htmlUrl: string;
}

export interface WorkflowRunSummary {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  durationSec: number | null;
  createdAtGh: string;
  htmlUrl: string;
}

export interface CommunityProfileFiles {
  readme: boolean;
  license: boolean;
  contributing: boolean;
  codeOfConduct: boolean;
  security: boolean;
  issueTemplate: boolean;
  prTemplate: boolean;
}

export interface VerificationIntel {
  fetchedAt: string | null;
  status: IntelSectionStatus;
  errorNote: string | null;
  workflows: WorkflowSummary[];
  workflowRuns: {
    totalChecked: number;
    passRatePct: number | null;
    medianDurationSec: number | null;
    recentRuns: WorkflowRunSummary[];
  };
  communityProfile: {
    status: 'available' | 'fork_na' | 'unavailable';
    healthPercentage: number | null;
    files: CommunityProfileFiles | null;
  };
  codeowners: {
    present: boolean | null;
    path: string | null;
  };
  branchProtection: {
    status: 'exposed' | 'requires_maintainer_scope' | 'unavailable';
    defaultBranchProtected: boolean | null;
    note: string;
  };
}

export interface ContributorSummary {
  login: string;
  avatarUrl: string | null;
  htmlUrl: string;
  contributions: number;
  sharePct: number;
  type: string;
}

export interface IssueSummaryItem {
  number: number;
  title: string;
  authorLogin: string;
  createdAtGh: string;
  ageDays: number;
  labels: string[];
  commentsCount: number;
  htmlUrl: string;
}

export interface ContributorsAndIssuesIntel {
  fetchedAt: string | null;
  status: IntelSectionStatus;
  errorNote: string | null;
  contributors: ContributorSummary[];
  top1SharePct: number | null;
  top3SharePct: number | null;
  sampledContributorsCount: number;
  participation: {
    status: 'available' | 'computing' | 'unavailable';
    all52w: number[];
    owner52w: number[];
    community52w: number[];
    ownerTotal: number;
    communityTotal: number;
    ownerSharePct: number | null;
  };
  issues: {
    openSampledCount: number;
    closedRecentCount: number;
    bugOpenCount: number;
    bugPct: number | null;
    medianCloseHours: number | null;
    untriagedOldest: IssueSummaryItem[];
  };
}

export interface ExtendedRepoIntel {
  openPrs: OpenPrQueueIntel | null;
  verification: VerificationIntel | null;
  contributorsAndIssues: ContributorsAndIssuesIntel | null;
}

export interface SyncSnapshotRecord {
  id: string;
  capturedAt: string;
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
}

export interface RepositoryAnalyticsResult {
  repository: RepositoryRecord;
  filters: AnalyticsFilters;
  windowAnchoredAt: string;
  availableTagStreams: string[];
  counts: {
    totalPullRequestsStored: number;
    mergedPullRequestsInWindow: number;
    closedUnmergedInWindow: number;
    excludedBotPullRequests: number;
    enrichedPullRequestsInWindow: number;
    totalReleasesStored: number;
    filteredReleasesInWindow: number;
  };
  metrics: {
    medianPrCycleTimeHours: ProvenancedMetric<number | null>;
    p90PrCycleTimeHours: ProvenancedMetric<number | null>;
    mergedPrThroughputPerWeek: ProvenancedMetric<number | null>;
    prRejectionRatePct: ProvenancedMetric<number | null>;
    releaseIntervalDays: ProvenancedMetric<number | null>;
    rapidFollowUpReleases: ProvenancedMetric<number | null>;
    medianPrSizeLines: ProvenancedMetric<number | null>;
    medianAdditions: ProvenancedMetric<number | null>;
    medianDeletions: ProvenancedMetric<number | null>;
    medianChangedFiles: ProvenancedMetric<number | null>;
    revertHeuristicPrs: ProvenancedMetric<number | null>;
    correctiveAnnotatedReleases: ProvenancedMetric<number | null>;
    ciPassRatePct: ProvenancedMetric<number | null>;
    selfMergedPrRatePct?: ProvenancedMetric<number | null>;
    uncommentedMergeRatePct?: ProvenancedMetric<number | null>;
    releaseDocumentationRatePct: ProvenancedMetric<number | null>;
    topContributorSharePct: ProvenancedMetric<number | null>;
    deploymentReworkRate: ProvenancedMetric<null>;
    failedDeploymentRecoveryTime: ProvenancedMetric<null>;
  };
  distributions: {
    prSizeBuckets: SizeBucketSummary[];
    velocityTimeline: VelocityTimelinePoint[];
    tagStreams: TagStreamSummary[];
    ciStatusCounts: Record<'pass' | 'fail' | 'pending' | 'neutral' | 'none', number>;
    releaseAnnotationCounts: Record<ReleaseClassification | 'Unannotated', number>;
    activePrAuthors: ActivePrAuthorSummary[];
    botPrSharePct: number | null;
    latestReleaseSummary: LatestReleaseSummary | null;
    momentum?: {
      cycleTime: MomentumDelta | null;
      throughput: MomentumDelta | null;
      releaseInterval: MomentumDelta | null;
    };
    busFactor?: BusFactorSummary;
  };
  objectives: EvaluatedObjective[];
  evidence: {
    pullRequests: EnrichedPrEvidence[];
    releases: ReleaseEvidence[];
  };
  extendedIntel: ExtendedRepoIntel | null;
  syncSnapshots: SyncSnapshotRecord[];
  measurementDistinctions: readonly string[];
}
