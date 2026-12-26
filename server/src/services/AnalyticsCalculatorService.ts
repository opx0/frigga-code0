import {
  MAX_ENRICHED_PRS,
  MEASUREMENT_DISTINCTIONS,
  METRIC_DEFINITIONS,
  MIN_PR_SAMPLE_SIZE,
  OBJECTIVE_METRIC_META,
} from '../domain/provenance.js';
import { computeMedian, computePercentile, roundTo } from '../domain/stats.js';
import {
  computeCycleTimeHours,
  extractLinkedPrNumbers,
  isBotAccount,
  isRevertPullRequest,
  parseTagStream,
} from '../domain/tagStream.js';
import type {
  ActivePrAuthorSummary,
  AnalyticsFilters,
  BusFactorSummary,
  DeliveryObjectiveInput,
  EnrichedPrEvidence,
  EvaluatedObjective,
  ExtendedRepoIntel,
  LatestReleaseSummary,
  MomentumDelta,
  PrEnrichmentInput,
  ProvenancedMetric,
  PullRequestInput,
  ReleaseAnnotationInput,
  ReleaseClassification,
  ReleaseEvidence,
  ReleaseInput,
  RepositoryAnalyticsResult,
  RepositoryRecord,
  SizeBucketSummary,
  SyncSnapshotRecord,
  TagStreamSummary,
  VelocityTimelinePoint,
} from '../domain/types.js';

interface AnalyticsCalculationInput {
  repository: RepositoryRecord;
  pullRequests: PullRequestInput[];
  enrichments: PrEnrichmentInput[];
  releases: ReleaseInput[];
  annotations: ReleaseAnnotationInput[];
  objectives: DeliveryObjectiveInput[];
  filters: AnalyticsFilters;
  extendedIntel?: ExtendedRepoIntel | null;
  syncSnapshots?: SyncSnapshotRecord[];
  referenceDate?: Date;
}

interface MergedPrEntry {
  pr: PullRequestInput;
  createdAt: Date;
  mergedAt: Date;
  cycleTimeHours: number;
  isBot: boolean;
  isRevert: boolean;
  linkedPrNumbers: number[];
}

interface FilteredReleaseEntry {
  rel: ReleaseInput;
  publishedAt: Date;
  stream: string;
}

interface PrSampleStatus {
  hasSufficientPrSample: boolean;
  insufficientPrStatus: ProvenancedMetric['status'];
  insufficientPrDisplay: string;
  insufficientPrReason: string | undefined;
}

const PR_SIZE_BUCKET_SPECS: ReadonlyArray<{
  bucket: SizeBucketSummary['bucket'];
  label: string;
  range: string;
  maxLines: number;
}> = [
  { bucket: 'XS', label: 'Extra Small', range: '0 to 10 lines', maxLines: 10 },
  { bucket: 'S', label: 'Small', range: '11 to 50 lines', maxLines: 50 },
  { bucket: 'M', label: 'Medium', range: '51 to 250 lines', maxLines: 250 },
  { bucket: 'L', label: 'Large', range: '251 to 1,000 lines', maxLines: 1000 },
  { bucket: 'XL', label: 'Extra Large', range: '>1,000 lines', maxLines: Number.POSITIVE_INFINITY },
];

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getIsoWeekStart(date: Date): string {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay();
  const diff = (day === 0 ? -6 : 1) - day;
  copy.setUTCDate(copy.getUTCDate() + diff);
  return copy.toISOString().slice(0, 10);
}

function formatNumberDisplay(value: number | null, unit: string, decimals = 1): string {
  if (value === null) {
    return 'Unavailable';
  }
  const rounded = roundTo(value, decimals);
  return `${rounded} ${unit}`.trim();
}

function buildMetric<T>(
  def: {
    key: string;
    label: string;
    analyticalArea: ProvenancedMetric['analyticalArea'];
    unit: string;
    provenance: ProvenancedMetric['provenance'];
    dataSource: string;
    boundaryDefinition: string;
  },
  params: {
    value: T;
    displayValue: string;
    sampleSize: number;
    status: ProvenancedMetric['status'];
    statusReason?: string;
    evidenceType: ProvenancedMetric['evidenceType'];
    evidenceIds: number[];
  },
): ProvenancedMetric<T> {
  return {
    ...def,
    ...params,
  };
}

function buildPrSampleMetric(
  definition: (typeof METRIC_DEFINITIONS)[keyof typeof METRIC_DEFINITIONS],
  sampleStatus: PrSampleStatus,
  params: {
    value: number | null;
    okDisplay: string;
    sampleSize: number;
    evidenceIds: number[];
  },
): ProvenancedMetric<number | null> {
  const { hasSufficientPrSample, insufficientPrStatus, insufficientPrDisplay, insufficientPrReason } =
    sampleStatus;
  return buildMetric(definition, {
    value: hasSufficientPrSample ? params.value : null,
    displayValue: hasSufficientPrSample ? params.okDisplay : insufficientPrDisplay,
    sampleSize: params.sampleSize,
    status: hasSufficientPrSample ? 'ok' : insufficientPrStatus,
    statusReason: insufficientPrReason,
    evidenceType: 'pull_requests',
    evidenceIds: params.evidenceIds,
  });
}

function buildUnavailableTelemetryMetric(
  definition: (typeof METRIC_DEFINITIONS)[keyof typeof METRIC_DEFINITIONS],
): ProvenancedMetric<null> {
  return buildMetric(definition, {
    value: null,
    displayValue: 'Unavailable',
    sampleSize: 0,
    status: 'unavailable',
    statusReason: 'Requires external deployment pipeline & incident telemetry.',
    evidenceType: 'none',
    evidenceIds: [],
  });
}

function partitionPullRequests(
  pullRequests: PullRequestInput[],
  cutoff: Date | null,
  excludeBots: boolean,
) {
  const mergedInWindowAllAuthors: MergedPrEntry[] = [];
  let closedUnmergedInWindow = 0;

  for (const pr of pullRequests) {
    const createdAt = toDate(pr.createdAtGh);
    const mergedAt = toDate(pr.mergedAtGh);
    const isBot = pr.isBot ?? isBotAccount(pr.authorLogin, pr.authorType);

    if (mergedAt && createdAt) {
      if (cutoff && mergedAt < cutoff) {
        continue;
      }
      mergedInWindowAllAuthors.push({
        pr,
        createdAt,
        mergedAt,
        cycleTimeHours: computeCycleTimeHours(createdAt, mergedAt) ?? 0,
        isBot,
        isRevert: pr.isRevertHeuristic ?? isRevertPullRequest(pr.title, pr.headRef, pr.labels),
        linkedPrNumbers: pr.linkedPrNumbers ?? extractLinkedPrNumbers(pr.title),
      });
    } else if (pr.state === 'closed') {
      const closedRef = toDate(pr.closedAtGh) ?? toDate(pr.updatedAtGh) ?? createdAt;
      if (!cutoff || (closedRef && closedRef >= cutoff)) {
        closedUnmergedInWindow += 1;
      }
    }
  }

  mergedInWindowAllAuthors.sort((a, b) => b.mergedAt.getTime() - a.mergedAt.getTime());

  const excludedBotPullRequests = excludeBots
    ? mergedInWindowAllAuthors.filter((entry) => entry.isBot).length
    : 0;

  const activeMergedPrs = excludeBots
    ? mergedInWindowAllAuthors.filter((entry) => !entry.isBot)
    : mergedInWindowAllAuthors;

  const activePrNumbers = activeMergedPrs.map((entry) => entry.pr.number);
  const hasSufficientPrSample = activeMergedPrs.length >= MIN_PR_SAMPLE_SIZE;
  const sampleStatus: PrSampleStatus = {
    hasSufficientPrSample,
    insufficientPrStatus: activeMergedPrs.length === 0 ? 'no_data' : 'insufficient_sample',
    insufficientPrDisplay:
      activeMergedPrs.length === 0 ? 'No merged PRs' : 'Insufficient PR sample',
    insufficientPrReason: hasSufficientPrSample
      ? undefined
      : `Requires at least ${MIN_PR_SAMPLE_SIZE} merged PRs in window (found ${activeMergedPrs.length}).`,
  };

  return {
    mergedInWindowAllAuthors,
    closedUnmergedInWindow,
    excludedBotPullRequests,
    activeMergedPrs,
    activePrNumbers,
    sampleStatus,
  };
}

function buildVelocityTimeline(activeMergedPrs: MergedPrEntry[]): VelocityTimelinePoint[] {
  const weekGroups = new Map<string, { cycleTimes: number[]; prNumbers: number[] }>();
  for (const entry of activeMergedPrs) {
    const week = getIsoWeekStart(entry.mergedAt);
    const bucket = weekGroups.get(week) ?? { cycleTimes: [], prNumbers: [] };
    bucket.cycleTimes.push(entry.cycleTimeHours);
    bucket.prNumbers.push(entry.pr.number);
    weekGroups.set(week, bucket);
  }
  return Array.from(weekGroups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, bucket]) => {
      const med = computeMedian(bucket.cycleTimes);
      return {
        weekStart,
        mergedCount: bucket.prNumbers.length,
        medianCycleTimeHours: med !== null ? roundTo(med, 2) : null,
        prNumbers: bucket.prNumbers,
      };
    });
}

function computePrVelocityAndAuthors(
  mergedInWindowAllAuthors: MergedPrEntry[],
  activeMergedPrs: MergedPrEntry[],
  activePrNumbers: number[],
  closedUnmergedInWindow: number,
  sampleStatus: PrSampleStatus,
  filters: AnalyticsFilters,
  anchor: Date,
) {
  const { hasSufficientPrSample } = sampleStatus;
  const cycleTimes = activeMergedPrs.map((entry) => entry.cycleTimeHours);
  const medianCycleRaw = hasSufficientPrSample ? computeMedian(cycleTimes) : null;
  const medianCycleRounded = medianCycleRaw !== null ? roundTo(medianCycleRaw, 2) : null;
  const p90CycleRaw = hasSufficientPrSample ? computePercentile(cycleTimes, 0.9) : null;
  const p90CycleRounded = p90CycleRaw !== null ? roundTo(p90CycleRaw, 2) : null;

  const medianPrCycleTimeHours = buildPrSampleMetric(
    METRIC_DEFINITIONS.medianPrCycleTimeHours,
    sampleStatus,
    {
      value: medianCycleRounded,
      okDisplay: formatNumberDisplay(medianCycleRounded, 'hrs', 1),
      sampleSize: activeMergedPrs.length,
      evidenceIds: activePrNumbers,
    },
  );

  const p90PrCycleTimeHours = buildPrSampleMetric(
    METRIC_DEFINITIONS.p90PrCycleTimeHours,
    sampleStatus,
    {
      value: p90CycleRounded,
      okDisplay: formatNumberDisplay(p90CycleRounded, 'hrs', 1),
      sampleSize: activeMergedPrs.length,
      evidenceIds: activePrNumbers,
    },
  );

  const totalClosedConsidered = activeMergedPrs.length + closedUnmergedInWindow;
  const hasSufficientClosedSample = totalClosedConsidered >= MIN_PR_SAMPLE_SIZE;
  const rejectionRateValue = hasSufficientClosedSample
    ? roundTo((closedUnmergedInWindow / totalClosedConsidered) * 100, 1)
    : null;

  const prRejectionRatePct = buildMetric(METRIC_DEFINITIONS.prRejectionRatePct, {
    value: rejectionRateValue,
    displayValue: hasSufficientClosedSample
      ? `${rejectionRateValue}%`
      : totalClosedConsidered === 0
        ? 'No closed PRs'
        : 'Insufficient PR sample',
    sampleSize: totalClosedConsidered,
    status: hasSufficientClosedSample
      ? 'ok'
      : totalClosedConsidered === 0
        ? 'no_data'
        : 'insufficient_sample',
    statusReason: hasSufficientClosedSample
      ? undefined
      : `Requires at least ${MIN_PR_SAMPLE_SIZE} closed PRs in window (found ${totalClosedConsidered}).`,
    evidenceType: 'pull_requests',
    evidenceIds: activePrNumbers,
  });

  const botMergedCountAll = mergedInWindowAllAuthors.filter((entry) => entry.isBot).length;
  const botPrSharePct =
    mergedInWindowAllAuthors.length > 0
      ? roundTo((botMergedCountAll / mergedInWindowAllAuthors.length) * 100, 1)
      : null;

  const authorCounts = new Map<string, { prCount: number; isBot: boolean }>();
  for (const entry of activeMergedPrs) {
    const existing = authorCounts.get(entry.pr.authorLogin) ?? {
      prCount: 0,
      isBot: entry.isBot,
    };
    existing.prCount += 1;
    authorCounts.set(entry.pr.authorLogin, existing);
  }
  const activePrAuthors: ActivePrAuthorSummary[] = Array.from(authorCounts.entries())
    .map(([login, info]) => ({
      login,
      prCount: info.prCount,
      sharePct:
        activeMergedPrs.length > 0
          ? roundTo((info.prCount / activeMergedPrs.length) * 100, 1)
          : 0,
      isBot: info.isBot,
    }))
    .sort((a, b) => b.prCount - a.prCount || a.login.localeCompare(b.login))
    .slice(0, 12);

  let throughputValue: number | null = null;
  if (hasSufficientPrSample) {
    const earliest = activeMergedPrs[activeMergedPrs.length - 1];
    const latest = activeMergedPrs[0];
    const effectiveWeeks =
      filters.windowDays !== 'all'
        ? Math.max(1, filters.windowDays / 7)
        : earliest && latest
          ? Math.max(
              7,
              (Math.max(latest.mergedAt.getTime(), anchor.getTime()) -
                earliest.mergedAt.getTime()) /
                86_400_000,
            ) / 7
          : 1;
    throughputValue = roundTo(activeMergedPrs.length / effectiveWeeks, 2);
  }

  const mergedPrThroughputPerWeek = buildPrSampleMetric(
    METRIC_DEFINITIONS.mergedPrThroughputPerWeek,
    sampleStatus,
    {
      value: throughputValue,
      okDisplay: formatNumberDisplay(throughputValue, 'PRs/wk', 1),
      sampleSize: activeMergedPrs.length,
      evidenceIds: activePrNumbers,
    },
  );

  return {
    medianPrCycleTimeHours,
    p90PrCycleTimeHours,
    prRejectionRatePct,
    mergedPrThroughputPerWeek,
    activePrAuthors,
    botPrSharePct,
    velocityTimeline: buildVelocityTimeline(activeMergedPrs),
  };
}

function analyzeReleaseStreams(
  releases: ReleaseInput[],
  filters: AnalyticsFilters,
  cutoff: Date | null,
  anchor: Date,
) {
  const publishedNonDraftReleases: FilteredReleaseEntry[] = releases
    .filter((rel) => !rel.draft)
    .map((rel) => ({
      rel,
      publishedAt: toDate(rel.publishedAtGh) ?? toDate(rel.createdAtGh) ?? anchor,
      stream: rel.tagStream?.trim() || parseTagStream(rel.tagName),
    }));

  const availableTagStreams = Array.from(
    new Set(publishedNonDraftReleases.map((entry) => entry.stream)),
  ).sort((a, b) => {
    if (a === 'core') return -1;
    if (b === 'core') return 1;
    return a.localeCompare(b);
  });

  const filteredReleases = publishedNonDraftReleases
    .filter((entry) => {
      if (cutoff && entry.publishedAt < cutoff) return false;
      if (!filters.includePrereleases && entry.rel.prerelease) return false;
      if (filters.tagStream !== 'all' && entry.stream !== filters.tagStream) return false;
      return true;
    })
    .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());

  const releasesByStream = new Map<string, FilteredReleaseEntry[]>();
  for (const entry of filteredReleases) {
    const list = releasesByStream.get(entry.stream) ?? [];
    list.push(entry);
    releasesByStream.set(entry.stream, list);
  }

  const allIntervalsDays: number[] = [];
  const intervalByReleaseId = new Map<number, number | null>();
  const intervalHoursByReleaseId = new Map<number, number | null>();
  const rapidFollowUpIds: number[] = [];
  const tagStreams: TagStreamSummary[] = [];

  for (const [stream, list] of releasesByStream.entries()) {
    const streamIntervals: number[] = [];
    for (const [i, current] of list.entries()) {
      const prev = list[i - 1];
      if (!prev) {
        intervalByReleaseId.set(current.rel.githubReleaseId, null);
        intervalHoursByReleaseId.set(current.rel.githubReleaseId, null);
        continue;
      }
      const diffMs = Math.max(0, current.publishedAt.getTime() - prev.publishedAt.getTime());
      const diffDays = roundTo(diffMs / 86_400_000, 2);
      const diffHours = roundTo(diffMs / 3_600_000, 1);
      intervalByReleaseId.set(current.rel.githubReleaseId, diffDays);
      intervalHoursByReleaseId.set(current.rel.githubReleaseId, diffHours);
      streamIntervals.push(diffDays);
      allIntervalsDays.push(diffDays);
      if (diffHours <= 24) {
        rapidFollowUpIds.push(current.rel.githubReleaseId);
      }
    }
    const streamMed = computeMedian(streamIntervals);
    const latest = list[list.length - 1];
    tagStreams.push({
      stream,
      releaseCount: list.length,
      intervalCount: streamIntervals.length,
      medianIntervalDays: streamMed !== null ? roundTo(streamMed, 2) : null,
      latestTag: latest?.rel.tagName ?? null,
      latestPublishedAt: latest ? latest.publishedAt.toISOString() : null,
    });
  }

  tagStreams.sort((a, b) => {
    if (a.stream === 'core') return -1;
    if (b.stream === 'core') return 1;
    return b.releaseCount - a.releaseCount || a.stream.localeCompare(b.stream);
  });

  const releaseMedianRaw = allIntervalsDays.length > 0 ? computeMedian(allIntervalsDays) : null;
  const releaseMedianRounded = releaseMedianRaw !== null ? roundTo(releaseMedianRaw, 2) : null;
  const releaseEvidenceIds = filteredReleases
    .slice()
    .reverse()
    .map((entry) => entry.rel.githubReleaseId);

  const releaseIntervalDays = buildMetric(METRIC_DEFINITIONS.releaseIntervalDays, {
    value: releaseMedianRounded,
    displayValue:
      filteredReleases.length === 0
        ? 'No releases'
        : allIntervalsDays.length === 0
          ? 'Need ≥2 releases in stream'
          : formatNumberDisplay(releaseMedianRounded, 'days', 1),
    sampleSize: allIntervalsDays.length > 0 ? allIntervalsDays.length : filteredReleases.length,
    status:
      filteredReleases.length === 0
        ? 'no_data'
        : allIntervalsDays.length === 0
          ? 'insufficient_sample'
          : 'ok',
    statusReason:
      filteredReleases.length === 0
        ? 'No matching published releases in the selected filters.'
        : allIntervalsDays.length === 0
          ? 'At least 2 releases within the same tag stream are required to compute a release interval.'
          : undefined,
    evidenceType: 'releases',
    evidenceIds: releaseEvidenceIds,
  });

  const rapidFollowUpReleases = buildMetric(METRIC_DEFINITIONS.rapidFollowUpReleases, {
    value: filteredReleases.length > 0 ? rapidFollowUpIds.length : null,
    displayValue:
      filteredReleases.length === 0
        ? 'No releases'
        : `${rapidFollowUpIds.length} ${rapidFollowUpIds.length === 1 ? 'release' : 'releases'}`,
    sampleSize: allIntervalsDays.length,
    status: filteredReleases.length > 0 ? 'ok' : 'no_data',
    statusReason:
      filteredReleases.length > 0
        ? undefined
        : 'No published releases in the selected filters.',
    evidenceType: 'releases',
    evidenceIds: rapidFollowUpIds,
  });

  const sortedAllPublishedDesc = publishedNonDraftReleases
    .slice()
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
  const newestRelease =
    filteredReleases[filteredReleases.length - 1] ?? sortedAllPublishedDesc[0];
  const latestReleaseSummary: LatestReleaseSummary | null = newestRelease
    ? {
        tagName: newestRelease.rel.tagName,
        tagStream: newestRelease.stream,
        publishedAtGh: newestRelease.publishedAt.toISOString(),
        daysSinceRelease: roundTo(
          Math.max(0, (anchor.getTime() - newestRelease.publishedAt.getTime()) / 86_400_000),
          1,
        ),
      }
    : null;

  return {
    publishedNonDraftReleases,
    availableTagStreams,
    filteredReleases,
    intervalByReleaseId,
    intervalHoursByReleaseId,
    releaseEvidenceIds,
    tagStreams,
    releaseIntervalDays,
    rapidFollowUpReleases,
    latestReleaseSummary,
  };
}

function computeSampledChangesAndCi(
  activeMergedPrs: MergedPrEntry[],
  enrichmentMap: Map<number, PrEnrichmentInput>,
  sampleStatus: PrSampleStatus,
) {
  const {
    hasSufficientPrSample,
    insufficientPrStatus,
    insufficientPrDisplay,
    insufficientPrReason,
  } = sampleStatus;

  const enrichedEntries = activeMergedPrs
    .map((entry) => ({
      entry,
      enrichment: enrichmentMap.get(entry.pr.number) ?? null,
    }))
    .filter(
      (pair): pair is { entry: MergedPrEntry; enrichment: PrEnrichmentInput } =>
        pair.enrichment !== null,
    )
    .slice(0, MAX_ENRICHED_PRS);

  const enrichedPrIds = enrichedEntries.map((pair) => pair.entry.pr.number);
  const prSizeBuckets: SizeBucketSummary[] = PR_SIZE_BUCKET_SPECS.map(
    ({ bucket, label, range }) => ({
      bucket,
      label,
      range,
      count: 0,
      prNumbers: [],
    }),
  );

  const totalLineValues: number[] = [];
  const additionValues: number[] = [];
  const deletionValues: number[] = [];
  const changedFileValues: number[] = [];
  const ciStatusCounts: Record<'pass' | 'fail' | 'pending' | 'neutral' | 'none', number> = {
    pass: 0,
    fail: 0,
    pending: 0,
    neutral: 0,
    none: 0,
  };
  const ciCheckedPrIds: number[] = [];

  for (const { entry, enrichment } of enrichedEntries) {
    const total = enrichment.additions + enrichment.deletions;
    totalLineValues.push(total);
    additionValues.push(enrichment.additions);
    deletionValues.push(enrichment.deletions);
    changedFileValues.push(enrichment.changedFiles);

    const targetBucket =
      prSizeBuckets.find((_, idx) => total <= (PR_SIZE_BUCKET_SPECS[idx]?.maxLines ?? Infinity)) ??
      prSizeBuckets[prSizeBuckets.length - 1];
    if (targetBucket) {
      targetBucket.count += 1;
      targetBucket.prNumbers.push(entry.pr.number);
    }

    const ciBucket: keyof typeof ciStatusCounts =
      enrichment.ciTotalCount === 0 ||
      enrichment.ciStatus === 'none' ||
      enrichment.ciStatus === 'unknown'
        ? 'none'
        : enrichment.ciStatus;
    ciStatusCounts[ciBucket] += 1;
    if (ciBucket !== 'none') {
      ciCheckedPrIds.push(entry.pr.number);
    }
  }

  const canComputeSampledMetrics = hasSufficientPrSample && enrichedEntries.length > 0;
  const sampledStatus: ProvenancedMetric['status'] = !hasSufficientPrSample
    ? insufficientPrStatus
    : enrichedEntries.length === 0
      ? 'no_data'
      : 'ok';
  const sampledStatusReason = !hasSufficientPrSample
    ? insufficientPrReason
    : enrichedEntries.length === 0
      ? 'No PR detail enrichment snapshots available for the active PRs.'
      : undefined;

  const buildSampledPrMetric = (
    definition: (typeof METRIC_DEFINITIONS)[keyof typeof METRIC_DEFINITIONS],
    rawMedian: number | null,
    formatOk: (val: number) => string,
  ): ProvenancedMetric<number | null> =>
    buildMetric(definition, {
      value: rawMedian !== null ? roundTo(rawMedian, 1) : null,
      displayValue: canComputeSampledMetrics
        ? formatOk(rawMedian ?? 0)
        : sampledStatus === 'insufficient_sample'
          ? 'Insufficient PR sample'
          : 'No sampled PRs',
      sampleSize: enrichedEntries.length,
      status: sampledStatus,
      statusReason: sampledStatusReason,
      evidenceType: 'pull_requests',
      evidenceIds: enrichedPrIds,
    });

  const medianPrSizeLines = buildSampledPrMetric(
    METRIC_DEFINITIONS.medianPrSizeLines,
    canComputeSampledMetrics ? computeMedian(totalLineValues) : null,
    (val) => formatNumberDisplay(val, 'lines', 0),
  );
  const medianAdditions = buildSampledPrMetric(
    METRIC_DEFINITIONS.medianAdditions,
    canComputeSampledMetrics ? computeMedian(additionValues) : null,
    (val) => `+${Math.round(val)}`,
  );
  const medianDeletions = buildSampledPrMetric(
    METRIC_DEFINITIONS.medianDeletions,
    canComputeSampledMetrics ? computeMedian(deletionValues) : null,
    (val) => `-${Math.round(val)}`,
  );
  const medianChangedFiles = buildSampledPrMetric(
    METRIC_DEFINITIONS.medianChangedFiles,
    canComputeSampledMetrics ? computeMedian(changedFileValues) : null,
    (val) => formatNumberDisplay(val, 'files', 1),
  );

  const ciPassValue =
    hasSufficientPrSample && ciCheckedPrIds.length > 0
      ? roundTo((ciStatusCounts.pass / ciCheckedPrIds.length) * 100, 1)
      : null;

  const ciPassRatePct = buildMetric(METRIC_DEFINITIONS.ciPassRatePct, {
    value: ciPassValue,
    displayValue: !hasSufficientPrSample
      ? insufficientPrDisplay
      : ciCheckedPrIds.length === 0
        ? 'No CI check runs recorded'
        : `${ciPassValue}%`,
    sampleSize: ciCheckedPrIds.length,
    status: !hasSufficientPrSample
      ? insufficientPrStatus
      : ciCheckedPrIds.length === 0
        ? 'no_data'
        : 'ok',
    statusReason: !hasSufficientPrSample
      ? insufficientPrReason
      : ciCheckedPrIds.length === 0
        ? 'No GitHub check runs found on enriched PR head commits.'
        : undefined,
    evidenceType: 'pull_requests',
    evidenceIds: ciCheckedPrIds,
  });

  const knownSelfMergeSample = enrichedEntries
    .map(({ entry, enrichment }) => {
      const resolvedIsSelfMerged =
        enrichment.isSelfMerged ??
        (enrichment.mergedByLogin
          ? enrichment.mergedByLogin.toLowerCase() === entry.pr.authorLogin.toLowerCase()
          : null);
      return { entry, resolvedIsSelfMerged };
    })
    .filter(
      (item): item is { entry: MergedPrEntry; resolvedIsSelfMerged: boolean } =>
        item.resolvedIsSelfMerged !== null,
    );

  let selfMergedPrRatePct: ProvenancedMetric<number | null>;
  if (knownSelfMergeSample.length === 0) {
    selfMergedPrRatePct = buildMetric(METRIC_DEFINITIONS.selfMergedPrRatePct, {
      value: null,
      displayValue: 'Sync to sample',
      sampleSize: 0,
      status: 'no_data',
      statusReason: 'Re-sync repository to capture PR merger attribution.',
      evidenceType: 'none',
      evidenceIds: [],
    });
  } else {
    const selfMergedEntries = knownSelfMergeSample.filter((item) => item.resolvedIsSelfMerged);
    const pct = roundTo((selfMergedEntries.length / knownSelfMergeSample.length) * 100, 1);
    selfMergedPrRatePct = buildMetric(METRIC_DEFINITIONS.selfMergedPrRatePct, {
      value: pct,
      displayValue: `${pct}%`,
      sampleSize: knownSelfMergeSample.length,
      status: 'ok',
      evidenceType: 'pull_requests',
      evidenceIds:
        selfMergedEntries.length > 0
          ? selfMergedEntries.map((e) => e.entry.pr.number)
          : knownSelfMergeSample.map((e) => e.entry.pr.number),
    });
  }

  const knownCommentSample = enrichedEntries.filter(
    ({ enrichment }) =>
      enrichment.commentsCount != null || enrichment.reviewCommentsCount != null,
  );

  let uncommentedMergeRatePct: ProvenancedMetric<number | null>;
  if (knownCommentSample.length === 0) {
    uncommentedMergeRatePct = buildMetric(METRIC_DEFINITIONS.uncommentedMergeRatePct, {
      value: null,
      displayValue: 'Sync to sample',
      sampleSize: 0,
      status: 'no_data',
      statusReason: 'Re-sync repository to capture PR comment counts.',
      evidenceType: 'none',
      evidenceIds: [],
    });
  } else {
    const zeroCommentEntries = knownCommentSample.filter(
      ({ enrichment }) =>
        (enrichment.commentsCount ?? 0) + (enrichment.reviewCommentsCount ?? 0) === 0,
    );
    const pct = roundTo((zeroCommentEntries.length / knownCommentSample.length) * 100, 1);
    uncommentedMergeRatePct = buildMetric(METRIC_DEFINITIONS.uncommentedMergeRatePct, {
      value: pct,
      displayValue: `${pct}%`,
      sampleSize: knownCommentSample.length,
      status: 'ok',
      evidenceType: 'pull_requests',
      evidenceIds:
        zeroCommentEntries.length > 0
          ? zeroCommentEntries.map((e) => e.entry.pr.number)
          : knownCommentSample.map((e) => e.entry.pr.number),
    });
  }

  return {
    enrichedEntriesCount: enrichedEntries.length,
    prSizeBuckets,
    ciStatusCounts,
    medianPrSizeLines,
    medianAdditions,
    medianDeletions,
    medianChangedFiles,
    ciPassRatePct,
    selfMergedPrRatePct,
    uncommentedMergeRatePct,
  };
}

function computeCorrectiveAndDocumentation(
  activeMergedPrs: MergedPrEntry[],
  sampleStatus: PrSampleStatus,
  filteredReleases: FilteredReleaseEntry[],
  releaseEvidenceIds: number[],
  resolveReleaseAnnotation: (rel: ReleaseInput) => ReleaseAnnotationInput | undefined,
) {
  const revertEntries = activeMergedPrs.filter((entry) => entry.isRevert);
  const revertIds = revertEntries.map((entry) => entry.pr.number);
  const revertRatePct =
    activeMergedPrs.length > 0
      ? roundTo((revertEntries.length / activeMergedPrs.length) * 100, 1)
      : 0;

  const revertHeuristicPrs = buildPrSampleMetric(
    METRIC_DEFINITIONS.revertHeuristicPrs,
    sampleStatus,
    {
      value: revertEntries.length,
      okDisplay: `${revertEntries.length} (${revertRatePct}%)`,
      sampleSize: activeMergedPrs.length,
      evidenceIds: revertIds,
    },
  );

  const releaseAnnotationCounts: Record<ReleaseClassification | 'Unannotated', number> = {
    Normal: 0,
    Hotfix: 0,
    Rollback: 0,
    Investigation: 0,
    Unannotated: 0,
  };
  const correctiveReleaseIds: number[] = [];
  let documentedReleasesCount = 0;

  for (const entry of filteredReleases) {
    const annotation = resolveReleaseAnnotation(entry.rel);
    const hasNotes = Boolean(entry.rel.body && entry.rel.body.trim().length > 0);
    if (hasNotes || annotation) {
      documentedReleasesCount += 1;
    }
    if (!annotation) {
      releaseAnnotationCounts.Unannotated += 1;
    } else {
      releaseAnnotationCounts[annotation.classification] += 1;
      if (
        annotation.classification === 'Hotfix' ||
        annotation.classification === 'Rollback' ||
        annotation.classification === 'Investigation'
      ) {
        correctiveReleaseIds.push(entry.rel.githubReleaseId);
      }
    }
  }

  const noReleasesReason =
    filteredReleases.length > 0 ? undefined : 'No published releases in the selected filters.';

  const correctiveAnnotatedReleases = buildMetric(METRIC_DEFINITIONS.correctiveAnnotatedReleases, {
    value: filteredReleases.length > 0 ? correctiveReleaseIds.length : null,
    displayValue:
      filteredReleases.length > 0 ? `${correctiveReleaseIds.length} releases` : 'No releases',
    sampleSize: filteredReleases.length,
    status: filteredReleases.length > 0 ? 'ok' : 'no_data',
    statusReason: noReleasesReason,
    evidenceType: 'releases',
    evidenceIds: correctiveReleaseIds,
  });

  const releaseDocPct =
    filteredReleases.length > 0
      ? roundTo((documentedReleasesCount / filteredReleases.length) * 100, 1)
      : null;

  const releaseDocumentationRatePct = buildMetric(METRIC_DEFINITIONS.releaseDocumentationRatePct, {
    value: releaseDocPct,
    displayValue: filteredReleases.length > 0 ? `${releaseDocPct}%` : 'No releases',
    sampleSize: filteredReleases.length,
    status: filteredReleases.length > 0 ? 'ok' : 'no_data',
    statusReason: noReleasesReason,
    evidenceType: 'releases',
    evidenceIds: releaseEvidenceIds,
  });

  return {
    revertHeuristicPrs,
    correctiveAnnotatedReleases,
    releaseDocumentationRatePct,
    releaseAnnotationCounts,
  };
}

function evaluateDeliveryObjectives(
  objectives: DeliveryObjectiveInput[],
  metricLookup: Record<string, ProvenancedMetric<number | null>>,
): EvaluatedObjective[] {
  return objectives.map((obj) => {
    const targetMetric = metricLookup[obj.metricKey];
    const meta = OBJECTIVE_METRIC_META[obj.metricKey];
    const comparator = obj.comparator || meta.defaultComparator;
    if (!targetMetric || targetMetric.status !== 'ok' || targetMetric.value === null) {
      return {
        id: obj.id,
        metricKey: obj.metricKey,
        label: obj.label || meta.defaultLabel,
        targetValue: obj.targetValue,
        comparator,
        unit: meta.unit,
        actualValue: null,
        status: 'insufficient_data',
        delta: null,
        sampleSize: targetMetric?.sampleSize ?? 0,
        notes: obj.notes ?? null,
      };
    }

    const passed =
      comparator === 'lte'
        ? targetMetric.value <= obj.targetValue
        : targetMetric.value >= obj.targetValue;

    return {
      id: obj.id,
      metricKey: obj.metricKey,
      label: obj.label || meta.defaultLabel,
      targetValue: obj.targetValue,
      comparator,
      unit: meta.unit,
      actualValue: targetMetric.value,
      status: passed ? 'pass' : 'breach',
      delta: roundTo(targetMetric.value - obj.targetValue, 2),
      sampleSize: targetMetric.sampleSize,
      notes: obj.notes ?? null,
    };
  });
}

function computeMinimumMajorityCount(countsDesc: number[], total: number): number | null {
  if (total <= 0 || countsDesc.length === 0) {
    return null;
  }
  const threshold = total * 0.5;
  let cumulative = 0;
  for (let i = 0; i < countsDesc.length; i += 1) {
    cumulative += countsDesc[i] ?? 0;
    if (cumulative > threshold) {
      return i + 1;
    }
  }
  return countsDesc.length;
}

function computeBusFactorSummary(
  mergedInWindowAllAuthors: MergedPrEntry[],
  extendedIntel: ExtendedRepoIntel | null,
): BusFactorSummary {
  const nonBotPrs = mergedInWindowAllAuthors.filter((entry) => !entry.isBot);
  const authorCounts = new Map<string, number>();
  for (const entry of nonBotPrs) {
    authorCounts.set(entry.pr.authorLogin, (authorCounts.get(entry.pr.authorLogin) ?? 0) + 1);
  }

  const sortedAuthors = Array.from(authorCounts.entries())
    .map(([login, prCount]) => ({ login, prCount }))
    .sort((a, b) => b.prCount - a.prCount || a.login.localeCompare(b.login));

  const totalNonBotPrs = nonBotPrs.length;
  const top1 = sortedAuthors[0];
  const windowPrBusFactor =
    totalNonBotPrs === 0
      ? null
      : computeMinimumMajorityCount(
          sortedAuthors.map((a) => a.prCount),
          totalNonBotPrs,
        );

  const validContributors = (extendedIntel?.contributorsAndIssues?.contributors ?? [])
    .filter((c) => typeof c.contributions === 'number' && c.contributions > 0)
    .slice()
    .sort((a, b) => b.contributions - a.contributions);

  const totalSampledCommits = validContributors.reduce((sum, c) => sum + c.contributions, 0);
  const allTimeCommitBusFactor =
    validContributors.length > 0 && totalSampledCommits > 0
      ? computeMinimumMajorityCount(
          validContributors.map((c) => c.contributions),
          totalSampledCommits,
        )
      : null;

  return {
    windowPrBusFactor,
    windowActiveAuthorCount: sortedAuthors.length,
    allTimeCommitBusFactor,
    top1AuthorLogin: totalNonBotPrs > 0 && top1 ? top1.login : null,
    top1AuthorSharePct:
      totalNonBotPrs > 0 && top1 ? roundTo((top1.prCount / totalNonBotPrs) * 100, 1) : null,
  };
}

function buildMomentumDelta(params: {
  currentMetric: ProvenancedMetric<number | null>;
  previousValue: number | null;
  previousSampleSize: number;
  minPriorSample: number;
  windowLabel: string;
  polarity: 'lower_is_better' | 'higher_is_better';
}): MomentumDelta {
  const {
    currentMetric,
    previousValue,
    previousSampleSize,
    minPriorSample,
    windowLabel,
    polarity,
  } = params;
  const currentValue = currentMetric.status === 'ok' ? currentMetric.value : null;

  if (
    currentMetric.status !== 'ok' ||
    currentValue === null ||
    previousSampleSize < minPriorSample ||
    previousValue === null
  ) {
    return {
      previousValue,
      absoluteDelta: null,
      percentDelta: null,
      previousSampleSize,
      windowLabel,
      direction: 'insufficient',
    };
  }

  const absoluteDelta = roundTo(currentValue - previousValue, 1);
  const percentDelta =
    previousValue > 0
      ? roundTo(((currentValue - previousValue) / previousValue) * 100, 1)
      : null;

  let direction: MomentumDelta['direction'];
  if ((percentDelta !== null && Math.abs(percentDelta) < 1) || absoluteDelta === 0) {
    direction = 'flat';
  } else if (polarity === 'lower_is_better') {
    direction = absoluteDelta < 0 ? 'improved' : 'regressed';
  } else {
    direction = absoluteDelta > 0 ? 'improved' : 'regressed';
  }

  return {
    previousValue,
    absoluteDelta,
    percentDelta,
    previousSampleSize,
    windowLabel,
    direction,
  };
}

function computePriorWindowMomentum(params: {
  filters: AnalyticsFilters;
  cutoff: Date | null;
  pullRequests: PullRequestInput[];
  publishedNonDraftReleases: FilteredReleaseEntry[];
  currentCycleTimeMetric: ProvenancedMetric<number | null>;
  currentThroughputMetric: ProvenancedMetric<number | null>;
  currentReleaseIntervalMetric: ProvenancedMetric<number | null>;
}): {
  cycleTime: MomentumDelta | null;
  throughput: MomentumDelta | null;
  releaseInterval: MomentumDelta | null;
} {
  const {
    filters,
    cutoff,
    pullRequests,
    publishedNonDraftReleases,
    currentCycleTimeMetric,
    currentThroughputMetric,
    currentReleaseIntervalMetric,
  } = params;

  if (filters.windowDays === 'all' || !cutoff) {
    return {
      cycleTime: null,
      throughput: null,
      releaseInterval: null,
    };
  }

  const windowDays = filters.windowDays;
  const prevCutoff = new Date(cutoff.getTime() - windowDays * 86_400_000);
  const windowLabel = `vs prior ${windowDays}d`;

  const prevCycleTimes: number[] = [];
  for (const pr of pullRequests) {
    const createdAt = toDate(pr.createdAtGh);
    const mergedAt = toDate(pr.mergedAtGh);
    if (!createdAt || !mergedAt) {
      continue;
    }
    if (mergedAt < prevCutoff || mergedAt >= cutoff) {
      continue;
    }
    const isBot = pr.isBot ?? isBotAccount(pr.authorLogin, pr.authorType);
    if (filters.excludeBots && isBot) {
      continue;
    }
    prevCycleTimes.push(computeCycleTimeHours(createdAt, mergedAt) ?? 0);
  }

  const prevPrSampleSize = prevCycleTimes.length;
  const hasPriorPrSample = prevPrSampleSize >= MIN_PR_SAMPLE_SIZE;
  const prevCycleMedianRaw = hasPriorPrSample ? computeMedian(prevCycleTimes) : null;
  const prevCycleMedian =
    prevCycleMedianRaw !== null ? roundTo(prevCycleMedianRaw, 2) : null;
  const effectiveWeeks = Math.max(1, windowDays / 7);
  const prevThroughput = hasPriorPrSample
    ? roundTo(prevPrSampleSize / effectiveWeeks, 2)
    : null;

  const prevFilteredReleases = publishedNonDraftReleases
    .filter((entry) => {
      if (entry.publishedAt < prevCutoff || entry.publishedAt >= cutoff) return false;
      if (!filters.includePrereleases && entry.rel.prerelease) return false;
      if (filters.tagStream !== 'all' && entry.stream !== filters.tagStream) return false;
      return true;
    })
    .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());

  const prevReleasesByStream = new Map<string, FilteredReleaseEntry[]>();
  for (const entry of prevFilteredReleases) {
    const list = prevReleasesByStream.get(entry.stream) ?? [];
    list.push(entry);
    prevReleasesByStream.set(entry.stream, list);
  }

  const prevIntervalsDays: number[] = [];
  for (const list of prevReleasesByStream.values()) {
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1]!;
      const curr = list[i]!;
      const diffDays = roundTo(
        Math.max(0, (curr.publishedAt.getTime() - prev.publishedAt.getTime()) / 86_400_000),
        2,
      );
      prevIntervalsDays.push(diffDays);
    }
  }

  const prevReleaseMedianRaw =
    prevIntervalsDays.length >= 1 ? computeMedian(prevIntervalsDays) : null;
  const prevReleaseMedian =
    prevReleaseMedianRaw !== null ? roundTo(prevReleaseMedianRaw, 2) : null;

  return {
    cycleTime: buildMomentumDelta({
      currentMetric: currentCycleTimeMetric,
      previousValue: prevCycleMedian,
      previousSampleSize: prevPrSampleSize,
      minPriorSample: MIN_PR_SAMPLE_SIZE,
      windowLabel,
      polarity: 'lower_is_better',
    }),
    throughput: buildMomentumDelta({
      currentMetric: currentThroughputMetric,
      previousValue: prevThroughput,
      previousSampleSize: prevPrSampleSize,
      minPriorSample: MIN_PR_SAMPLE_SIZE,
      windowLabel,
      polarity: 'higher_is_better',
    }),
    releaseInterval: buildMomentumDelta({
      currentMetric: currentReleaseIntervalMetric,
      previousValue: prevReleaseMedian,
      previousSampleSize: prevIntervalsDays.length,
      minPriorSample: 1,
      windowLabel,
      polarity: 'lower_is_better',
    }),
  };
}

function buildEvidencePayloads(
  activeMergedPrs: MergedPrEntry[],
  enrichmentMap: Map<number, PrEnrichmentInput>,
  filteredReleases: FilteredReleaseEntry[],
  intervalByReleaseId: Map<number, number | null>,
  intervalHoursByReleaseId: Map<number, number | null>,
  resolveReleaseAnnotation: (rel: ReleaseInput) => ReleaseAnnotationInput | undefined,
): { pullRequests: EnrichedPrEvidence[]; releases: ReleaseEvidence[] } {
  const pullRequests: EnrichedPrEvidence[] = activeMergedPrs.map((entry) => {
    const enrich = enrichmentMap.get(entry.pr.number);
    return {
      number: entry.pr.number,
      title: entry.pr.title,
      authorLogin: entry.pr.authorLogin,
      authorType: entry.pr.authorType,
      isBot: entry.isBot,
      htmlUrl: entry.pr.htmlUrl,
      createdAtGh: entry.createdAt.toISOString(),
      mergedAtGh: entry.mergedAt.toISOString(),
      cycleTimeHours: entry.cycleTimeHours,
      isRevertHeuristic: entry.isRevert,
      linkedPrNumbers: entry.linkedPrNumbers,
      labels: entry.pr.labels ?? [],
      enrichment: enrich
        ? {
            additions: enrich.additions,
            deletions: enrich.deletions,
            totalLines: enrich.additions + enrich.deletions,
            changedFiles: enrich.changedFiles,
            mergedByLogin: enrich.mergedByLogin ?? null,
            isSelfMerged:
              enrich.isSelfMerged ??
              (enrich.mergedByLogin
                ? enrich.mergedByLogin.toLowerCase() === entry.pr.authorLogin.toLowerCase()
                : null),
            commentsCount: enrich.commentsCount ?? null,
            reviewCommentsCount: enrich.reviewCommentsCount ?? null,
            ciStatus: enrich.ciStatus,
            ciTotalCount: enrich.ciTotalCount,
            ciPassedCount: enrich.ciPassedCount,
            ciFailedCount: enrich.ciFailedCount,
            ciPendingCount: enrich.ciPendingCount,
            checkRuns: enrich.checkRuns,
          }
        : null,
    };
  });

  const releases: ReleaseEvidence[] = filteredReleases
    .slice()
    .reverse()
    .map((entry) => {
      const ann = resolveReleaseAnnotation(entry.rel);
      const bodyTrimmed = (entry.rel.body ?? '').trim();
      const intervalHoursFromPrevious =
        intervalHoursByReleaseId.get(entry.rel.githubReleaseId) ?? null;
      return {
        githubReleaseId: entry.rel.githubReleaseId,
        tagName: entry.rel.tagName,
        tagStream: entry.stream,
        name: entry.rel.name ?? null,
        bodyPreview:
          bodyTrimmed.length > 260 ? `${bodyTrimmed.slice(0, 257)}...` : bodyTrimmed,
        hasReleaseNotes: bodyTrimmed.length > 0,
        htmlUrl: entry.rel.htmlUrl,
        prerelease: entry.rel.prerelease,
        publishedAtGh: entry.publishedAt.toISOString(),
        intervalDaysFromPrevious: intervalByReleaseId.get(entry.rel.githubReleaseId) ?? null,
        intervalHoursFromPrevious,
        isRapidFollowUp:
          intervalHoursFromPrevious !== null && intervalHoursFromPrevious <= 24,
        annotation: ann
          ? {
              id: ann.id,
              classification: ann.classification,
              note: ann.note,
              updatedBy: ann.updatedBy ?? null,
              updatedAt: ann.updatedAt ? new Date(ann.updatedAt).toISOString() : null,
            }
          : null,
      };
    });

  return { pullRequests, releases };
}

export class AnalyticsCalculatorService {
  static calculate(input: AnalyticsCalculationInput): RepositoryAnalyticsResult {
    const {
      repository,
      pullRequests,
      enrichments,
      releases,
      annotations,
      objectives,
      filters,
      extendedIntel = null,
      syncSnapshots = [],
      referenceDate,
    } = input;

    const anchor =
      referenceDate ??
      toDate(repository.snapshotCapturedAt) ??
      toDate(repository.lastSyncedAt) ??
      new Date();

    const cutoff =
      filters.windowDays === 'all'
        ? null
        : new Date(anchor.getTime() - filters.windowDays * 86_400_000);

    const enrichmentMap = new Map(enrichments.map((item) => [item.prNumber, item]));
    const annotationMap = new Map(annotations.map((item) => [item.githubReleaseId, item]));
    const annotationByTagMap = new Map(annotations.map((item) => [item.tagName, item]));
    const resolveReleaseAnnotation = (rel: ReleaseInput) =>
      annotationMap.get(rel.githubReleaseId) ?? annotationByTagMap.get(rel.tagName);

    const {
      mergedInWindowAllAuthors,
      closedUnmergedInWindow,
      excludedBotPullRequests,
      activeMergedPrs,
      activePrNumbers,
      sampleStatus,
    } = partitionPullRequests(pullRequests, cutoff, filters.excludeBots);

    const prVelocity = computePrVelocityAndAuthors(
      mergedInWindowAllAuthors,
      activeMergedPrs,
      activePrNumbers,
      closedUnmergedInWindow,
      sampleStatus,
      filters,
      anchor,
    );

    const releaseSummary = analyzeReleaseStreams(releases, filters, cutoff, anchor);
    const changesAndCi = computeSampledChangesAndCi(activeMergedPrs, enrichmentMap, sampleStatus);
    const correctiveAndDocs = computeCorrectiveAndDocumentation(
      activeMergedPrs,
      sampleStatus,
      releaseSummary.filteredReleases,
      releaseSummary.releaseEvidenceIds,
      resolveReleaseAnnotation,
    );

    const topContribValue = extendedIntel?.contributorsAndIssues?.top1SharePct ?? null;
    const topContributorSharePct = buildMetric(METRIC_DEFINITIONS.topContributorSharePct, {
      value: topContribValue,
      displayValue:
        topContribValue !== null ? `${roundTo(topContribValue, 1)}%` : 'Not synced',
      sampleSize: extendedIntel?.contributorsAndIssues?.sampledContributorsCount ?? 0,
      status: topContribValue !== null ? 'ok' : 'no_data',
      statusReason:
        topContribValue !== null
          ? undefined
          : 'Load Contributors intel to evaluate top-1 contributor concentration.',
      evidenceType: 'none',
      evidenceIds: [],
    });

    const deploymentReworkRate = buildUnavailableTelemetryMetric(
      METRIC_DEFINITIONS.deploymentReworkRate,
    );
    const failedDeploymentRecoveryTime = buildUnavailableTelemetryMetric(
      METRIC_DEFINITIONS.failedDeploymentRecoveryTime,
    );

    const evaluatedObjectives = evaluateDeliveryObjectives(objectives, {
      median_pr_cycle_time_hours: prVelocity.medianPrCycleTimeHours,
      release_interval_days: releaseSummary.releaseIntervalDays,
      median_pr_size_lines: changesAndCi.medianPrSizeLines,
      ci_pass_rate_pct: changesAndCi.ciPassRatePct,
      top_contributor_share_pct: topContributorSharePct,
    });

    const evidence = buildEvidencePayloads(
      activeMergedPrs,
      enrichmentMap,
      releaseSummary.filteredReleases,
      releaseSummary.intervalByReleaseId,
      releaseSummary.intervalHoursByReleaseId,
      resolveReleaseAnnotation,
    );

    const momentum = computePriorWindowMomentum({
      filters,
      cutoff,
      pullRequests,
      publishedNonDraftReleases: releaseSummary.publishedNonDraftReleases,
      currentCycleTimeMetric: prVelocity.medianPrCycleTimeHours,
      currentThroughputMetric: prVelocity.mergedPrThroughputPerWeek,
      currentReleaseIntervalMetric: releaseSummary.releaseIntervalDays,
    });

    const busFactor = computeBusFactorSummary(mergedInWindowAllAuthors, extendedIntel);

    return {
      repository,
      filters,
      windowAnchoredAt: anchor.toISOString(),
      availableTagStreams: releaseSummary.availableTagStreams,
      counts: {
        totalPullRequestsStored: pullRequests.length,
        mergedPullRequestsInWindow: activeMergedPrs.length,
        closedUnmergedInWindow,
        excludedBotPullRequests,
        enrichedPullRequestsInWindow: changesAndCi.enrichedEntriesCount,
        totalReleasesStored: releaseSummary.publishedNonDraftReleases.length,
        filteredReleasesInWindow: releaseSummary.filteredReleases.length,
      },
      metrics: {
        medianPrCycleTimeHours: prVelocity.medianPrCycleTimeHours,
        p90PrCycleTimeHours: prVelocity.p90PrCycleTimeHours,
        mergedPrThroughputPerWeek: prVelocity.mergedPrThroughputPerWeek,
        prRejectionRatePct: prVelocity.prRejectionRatePct,
        releaseIntervalDays: releaseSummary.releaseIntervalDays,
        rapidFollowUpReleases: releaseSummary.rapidFollowUpReleases,
        medianPrSizeLines: changesAndCi.medianPrSizeLines,
        medianAdditions: changesAndCi.medianAdditions,
        medianDeletions: changesAndCi.medianDeletions,
        medianChangedFiles: changesAndCi.medianChangedFiles,
        revertHeuristicPrs: correctiveAndDocs.revertHeuristicPrs,
        correctiveAnnotatedReleases: correctiveAndDocs.correctiveAnnotatedReleases,
        ciPassRatePct: changesAndCi.ciPassRatePct,
        selfMergedPrRatePct: changesAndCi.selfMergedPrRatePct,
        uncommentedMergeRatePct: changesAndCi.uncommentedMergeRatePct,
        releaseDocumentationRatePct: correctiveAndDocs.releaseDocumentationRatePct,
        topContributorSharePct,
        deploymentReworkRate,
        failedDeploymentRecoveryTime,
      },
      distributions: {
        prSizeBuckets: changesAndCi.prSizeBuckets,
        velocityTimeline: prVelocity.velocityTimeline,
        tagStreams: releaseSummary.tagStreams,
        ciStatusCounts: changesAndCi.ciStatusCounts,
        releaseAnnotationCounts: correctiveAndDocs.releaseAnnotationCounts,
        activePrAuthors: prVelocity.activePrAuthors,
        botPrSharePct: prVelocity.botPrSharePct,
        latestReleaseSummary: releaseSummary.latestReleaseSummary,
        momentum,
        busFactor,
      },
      objectives: evaluatedObjectives,
      evidence,
      extendedIntel,
      syncSnapshots,
      measurementDistinctions: MEASUREMENT_DISTINCTIONS,
    };
  }
}
