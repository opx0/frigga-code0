import { MAX_ENRICHED_PRS, OBJECTIVE_METRIC_META } from '../domain/provenance.js';
import type {
  AnalyticsFilters,
  DeliveryObjectiveInput,
  ExtendedRepoIntel,
  IntelSectionStatus,
  ObjectiveComparator,
  ObjectiveMetricKey,
  PrEnrichmentInput,
  PullRequestInput,
  RateLimitInfo,
  ReleaseAnnotationInput,
  ReleaseClassification,
  ReleaseInput,
  RepositoryAnalyticsResult,
  RepositoryRecord,
  SyncSnapshotRecord,
} from '../domain/types.js';
import { AppError } from '../errors/AppError.js';
import {
  DeliveryObjectiveModel,
  PrEnrichmentModel,
  PullRequestModel,
  ReleaseAnnotationModel,
  ReleaseModel,
  RepositoryIntelModel,
  RepositoryModel,
  SyncSnapshotModel,
  type RepositoryDocument,
} from '../models/index.js';
import { AnalyticsCalculatorService } from './AnalyticsCalculatorService.js';
import {
  GitHubAdapterService,
  type GitHubRepoMetadata,
  parseGitHubRepoIdentifier,
} from './GitHubAdapterService.js';
import {
  buildBaselineSyncSnapshotPayload,
  bulkUpsertEnrichments,
  bulkUpsertPullRequests,
  bulkUpsertReleases,
  toRepositoryMetadataFields,
  toRepositoryRecord,
} from './repositoryPersistence.js';

interface SyncSummary {
  repositoryId: string;
  fullName: string;
  syncStatus: RepositoryRecord['syncStatus'];
  enrichmentStatus: RepositoryRecord['enrichmentStatus'];
  enrichmentNote: string | null;
  prsNotModified: boolean;
  releasesNotModified: boolean;
  pullRequestsUpserted: number;
  releasesUpserted: number;
  pullRequestsEnriched: number;
  pullRequestsPaginationComplete: boolean;
  releasesPaginationComplete: boolean;
  rateLimit: RateLimitInfo | null;
}

interface RepositoryListItem {
  repository: RepositoryRecord;
  summary: Pick<
    RepositoryAnalyticsResult,
    | 'counts'
    | 'metrics'
    | 'objectives'
    | 'availableTagStreams'
    | 'windowAnchoredAt'
    | 'distributions'
  >;
}

function toObjectiveInput(doc: {
  _id: unknown;
  metricKey: ObjectiveMetricKey;
  label: string;
  targetValue: number;
  comparator: ObjectiveComparator;
  notes: string;
}): DeliveryObjectiveInput {
  return {
    id: String(doc._id),
    metricKey: doc.metricKey,
    label: doc.label,
    targetValue: doc.targetValue,
    comparator: doc.comparator,
    notes: doc.notes,
  };
}

function toAnnotationInput(doc: {
  _id: unknown;
  githubReleaseId: number;
  tagName: string;
  classification: ReleaseClassification;
  note: string;
  updatedBy: string;
  updatedAt: Date;
}): ReleaseAnnotationInput {
  return {
    id: String(doc._id),
    githubReleaseId: doc.githubReleaseId,
    tagName: doc.tagName,
    classification: doc.classification,
    note: doc.note,
    updatedBy: doc.updatedBy,
    updatedAt: doc.updatedAt,
  };
}

const INTEL_FRESH_MS = 15 * 60 * 1000;

function isIntelSectionFresh(fetchedAt: string | null | undefined, force: boolean): boolean {
  if (force || !fetchedAt) return false;
  const ms = new Date(fetchedAt).getTime();
  return Number.isFinite(ms) && Date.now() - ms < INTEL_FRESH_MS;
}

export class WorkspaceCrudService {
  private readonly githubAdapter: GitHubAdapterService;

  constructor(githubAdapter?: GitHubAdapterService) {
    this.githubAdapter = githubAdapter ?? new GitHubAdapterService();
  }

  private async getRepoDocOrThrow(repoId: string): Promise<RepositoryDocument> {
    const repo = await RepositoryModel.findById(repoId);
    if (!repo) {
      throw AppError.notFound(`Repository "${repoId}" not found.`);
    }
    return repo;
  }

  private async loadAnalyticsInputs(repoDoc: RepositoryDocument): Promise<{
    repository: RepositoryRecord;
    pullRequests: PullRequestInput[];
    enrichments: PrEnrichmentInput[];
    releases: ReleaseInput[];
    annotations: ReleaseAnnotationInput[];
    objectives: DeliveryObjectiveInput[];
    extendedIntel: ExtendedRepoIntel | null;
    syncSnapshots: SyncSnapshotRecord[];
  }> {
    const repositoryId = repoDoc._id;
    const [prs, enrichments, releases, annotations, objectives, intelDoc, snapshotDocs] =
      await Promise.all([
        PullRequestModel.find({ repositoryId }).lean(),
        PrEnrichmentModel.find({ repositoryId }).lean(),
        ReleaseModel.find({ repositoryId }).lean(),
        ReleaseAnnotationModel.find({ repositoryId }).lean(),
        DeliveryObjectiveModel.find({ repositoryId }).sort({ createdAt: 1 }).lean(),
        RepositoryIntelModel.findOne({ repositoryId }).lean(),
        SyncSnapshotModel.find({ repositoryId }).sort({ capturedAt: -1 }).limit(25).lean(),
      ]);

    const extendedIntel: ExtendedRepoIntel | null = intelDoc
      ? {
          openPrs: intelDoc.openPrs ?? null,
          verification: intelDoc.verification ?? null,
          contributorsAndIssues: intelDoc.contributorsAndIssues ?? null,
        }
      : null;

    const syncSnapshots: SyncSnapshotRecord[] = snapshotDocs.map((snap) => ({
      id: String(snap._id),
      capturedAt: snap.capturedAt.toISOString(),
      syncStatus: snap.syncStatus,
      enrichmentStatus: snap.enrichmentStatus,
      mergedPrsCount: snap.mergedPrsCount,
      medianCycleTimeHours: snap.medianCycleTimeHours ?? null,
      p90CycleTimeHours: snap.p90CycleTimeHours ?? null,
      medianPrSizeLines: snap.medianPrSizeLines ?? null,
      ciPassRatePct: snap.ciPassRatePct ?? null,
      releaseIntervalDays: snap.releaseIntervalDays ?? null,
      topContributorSharePct: snap.topContributorSharePct ?? null,
      note: snap.note ?? null,
    }));

    return {
      repository: toRepositoryRecord(repoDoc),
      extendedIntel,
      syncSnapshots,
      pullRequests: prs.map((pr) => ({
        number: pr.number,
        title: pr.title,
        state: pr.state,
        authorLogin: pr.authorLogin,
        authorType: pr.authorType,
        isBot: pr.isBot,
        htmlUrl: pr.htmlUrl,
        createdAtGh: pr.createdAtGh,
        updatedAtGh: pr.updatedAtGh,
        closedAtGh: pr.closedAtGh,
        mergedAtGh: pr.mergedAtGh,
        headSha: pr.headSha,
        baseRef: pr.baseRef,
        headRef: pr.headRef,
        labels: pr.labels,
        cycleTimeHours: pr.cycleTimeHours,
        isRevertHeuristic: pr.isRevertHeuristic,
        linkedPrNumbers: pr.linkedPrNumbers,
      })),
      enrichments: enrichments.map((enr) => ({
        prNumber: enr.prNumber,
        headSha: enr.headSha,
        additions: enr.additions,
        deletions: enr.deletions,
        changedFiles: enr.changedFiles,
        commitsCount: enr.commitsCount,
        mergedByLogin: enr.mergedByLogin ?? null,
        isSelfMerged: enr.isSelfMerged ?? null,
        commentsCount: enr.commentsCount ?? null,
        reviewCommentsCount: enr.reviewCommentsCount ?? null,
        ciStatus: enr.ciStatus,
        ciTotalCount: enr.ciTotalCount,
        ciPassedCount: enr.ciPassedCount,
        ciFailedCount: enr.ciFailedCount,
        ciPendingCount: enr.ciPendingCount,
        checkRuns: enr.checkRuns,
        fetchStatus: enr.fetchStatus,
        errorNote: enr.errorNote,
        enrichedAt: enr.enrichedAt,
      })),
      releases: releases.map((rel) => ({
        githubReleaseId: rel.githubReleaseId,
        tagName: rel.tagName,
        tagStream: rel.tagStream,
        name: rel.name,
        body: rel.body,
        htmlUrl: rel.htmlUrl,
        authorLogin: rel.authorLogin,
        draft: rel.draft,
        prerelease: rel.prerelease,
        createdAtGh: rel.createdAtGh,
        publishedAtGh: rel.publishedAtGh,
      })),
      annotations: annotations.map(toAnnotationInput),
      objectives: objectives.map(toObjectiveInput),
    };
  }

  async listRepositories(filters: AnalyticsFilters): Promise<RepositoryListItem[]> {
    const repos = await RepositoryModel.find()
      .sort({ isPreseeded: -1, createdAt: 1 })
      .exec();

    const items: RepositoryListItem[] = [];
    for (const repoDoc of repos) {
      const inputs = await this.loadAnalyticsInputs(repoDoc);
      const fullAnalytics = AnalyticsCalculatorService.calculate({
        ...inputs,
        filters,
      });
      items.push({
        repository: fullAnalytics.repository,
        summary: {
          counts: fullAnalytics.counts,
          metrics: fullAnalytics.metrics,
          objectives: fullAnalytics.objectives,
          availableTagStreams: fullAnalytics.availableTagStreams,
          windowAnchoredAt: fullAnalytics.windowAnchoredAt,
          distributions: fullAnalytics.distributions,
        },
      });
    }

    return items;
  }

  async getRepositoryById(repoId: string): Promise<RepositoryRecord> {
    const doc = await this.getRepoDocOrThrow(repoId);
    return toRepositoryRecord(doc);
  }

  async registerRepository(params: {
    identifier: string;
    syncOnCreate?: boolean;
  }): Promise<{ repository: RepositoryRecord; syncSummary: SyncSummary | null }> {
    const parsed = parseGitHubRepoIdentifier(params.identifier);
    const existing = await RepositoryModel.findOne({ fullName: parsed.fullName });
    if (existing) {
      throw AppError.conflict(`Repository "${parsed.fullName}" is already registered.`);
    }

    let metadata: GitHubRepoMetadata = {
      owner: parsed.owner,
      name: parsed.name,
      fullName: parsed.fullName,
      htmlUrl: `https://github.com/${parsed.owner}/${parsed.name}`,
      description: null,
      defaultBranch: 'main',
      language: null,
      homepage: null,
      licenseName: null,
      topics: [],
      starsCount: null,
      forksCount: null,
      openIssuesCount: null,
      sizeKb: null,
      isArchived: false,
      isFork: false,
      createdAtGh: null,
      pushedAtGh: null,
    };
    let repoEtag: string | null = null;
    let rateLimit: RateLimitInfo | null = null;

    if (params.syncOnCreate !== false) {
      const metaRes = await this.githubAdapter.fetchRepositoryMetadata(parsed.owner, parsed.name);
      if (metaRes.data) {
        metadata = metaRes.data;
      }
      repoEtag = metaRes.etag;
      rateLimit = metaRes.rateLimit;
    }

    const created = await RepositoryModel.create({
      fullName: metadata.fullName,
      owner: metadata.owner,
      name: metadata.name,
      ...toRepositoryMetadataFields(metadata),
      repoEtag,
      profileType: 'custom',
      profileLabel: 'Public Repository',
      profileContext: metadata.description ?? 'Public GitHub repository tracked in ShipTrace.',
      coreQuestion: 'What delivery cadence, change characteristics, and verification signals are observable?',
      syncStatus: 'never',
      enrichmentStatus: 'none',
      isPreseeded: false,
      rateLimit,
    });

    if (params.syncOnCreate === false) {
      return {
        repository: toRepositoryRecord(created),
        syncSummary: null,
      };
    }

    const syncSummary = await this.syncRepository(String(created._id));
    const refreshed = await this.getRepoDocOrThrow(String(created._id));
    return {
      repository: toRepositoryRecord(refreshed),
      syncSummary,
    };
  }

  async syncRepository(repoId: string): Promise<SyncSummary> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const { owner, name } = repoDoc;
    let latestRateLimit: RateLimitInfo | null = repoDoc.rateLimit ?? null;
    let prsNotModified = false;
    let pullRequestsUpserted = 0;
    let releasesNotModified = false;
    let releasesUpserted = 0;
    let pullRequestsPaginationComplete = true;
    let releasesPaginationComplete = true;
    const paginationNotes: string[] = [];

    try {
      const metaRes = await this.githubAdapter.fetchRepositoryMetadata(
        owner,
        name,
        repoDoc.repoEtag,
      );
      latestRateLimit = metaRes.rateLimit ?? latestRateLimit;
      if (!metaRes.notModified && metaRes.data) {
        Object.assign(repoDoc, toRepositoryMetadataFields(metaRes.data));
        repoDoc.repoEtag = metaRes.etag;
      }

      if (!metaRes.notModified || repoDoc.languages.length === 0) {
        const langRes = await this.githubAdapter.fetchLanguages(owner, name);
        if (langRes.languages.length > 0) {
          repoDoc.languages = langRes.languages;
        }
        latestRateLimit = langRes.rateLimit ?? latestRateLimit;
      }

      const prRes = await this.githubAdapter.fetchClosedPullRequests(owner, name, repoDoc.prEtag);
      latestRateLimit = prRes.rateLimit ?? latestRateLimit;
      prsNotModified = prRes.notModified;
      pullRequestsPaginationComplete = prRes.complete;
      if (!prRes.notModified) {
        if (prRes.complete) {
          repoDoc.prEtag = prRes.etag;
        } else {
          paginationNotes.push(
            `PR history incomplete (${prRes.incompleteReason ?? 'more pages remain'}); kept the previous ETag so the next sync can backfill.`,
          );
        }
        pullRequestsUpserted = await bulkUpsertPullRequests(repoDoc._id, prRes.data);
      }

      const relRes = await this.githubAdapter.fetchReleases(owner, name, repoDoc.releasesEtag);
      latestRateLimit = relRes.rateLimit ?? latestRateLimit;
      releasesNotModified = relRes.notModified;
      releasesPaginationComplete = relRes.complete;
      if (!relRes.notModified) {
        if (relRes.complete) {
          repoDoc.releasesEtag = relRes.etag;
        } else {
          paginationNotes.push(
            `Release history incomplete (${relRes.incompleteReason ?? 'more pages remain'}); kept the previous ETag so the next sync can backfill.`,
          );
        }
        releasesUpserted = await bulkUpsertReleases(repoDoc._id, relRes.data);
      }
    } catch (err) {
      if (err instanceof AppError && err.code === 'GITHUB_RATE_LIMITED') {
        repoDoc.syncStatus = 'rate_limited';
        repoDoc.lastSyncError = err.message;
        repoDoc.rateLimit = this.githubAdapter.getLastObservedRateLimit() ?? latestRateLimit;
        await repoDoc.save();
      }
      throw err;
    }

    const enrichmentOutcome = await this.enrichRepositoryPullRequests(repoDoc, latestRateLimit);
    latestRateLimit = enrichmentOutcome.latestRateLimit;

    const now = new Date();
    const enrichmentDegraded =
      enrichmentOutcome.enrichmentStatus === 'partial' ||
      enrichmentOutcome.enrichmentStatus === 'rate_limited';
    const isDegraded = enrichmentDegraded || paginationNotes.length > 0;
    const combinedNote =
      [...paginationNotes, enrichmentOutcome.enrichmentNote].filter(Boolean).join(' ') || null;
    repoDoc.syncStatus = isDegraded ? 'partial' : 'synced';
    repoDoc.enrichmentStatus = enrichmentOutcome.enrichmentStatus;
    repoDoc.enrichmentNote = combinedNote;
    repoDoc.lastSyncedAt = now;
    repoDoc.snapshotCapturedAt = now;
    repoDoc.lastSyncError = isDegraded ? combinedNote : null;
    repoDoc.rateLimit = latestRateLimit;
    await repoDoc.save();

    await this.recordSyncSnapshotBestEffort(repoDoc, now, {
      prsNotModified,
      releasesNotModified,
      pullRequestsUpserted,
      releasesUpserted,
      pullRequestsEnriched: enrichmentOutcome.pullRequestsEnriched,
    });

    return {
      repositoryId: String(repoDoc._id),
      fullName: repoDoc.fullName,
      syncStatus: repoDoc.syncStatus,
      enrichmentStatus: repoDoc.enrichmentStatus,
      enrichmentNote: repoDoc.enrichmentNote ?? null,
      prsNotModified,
      releasesNotModified,
      pullRequestsUpserted,
      releasesUpserted,
      pullRequestsEnriched: enrichmentOutcome.pullRequestsEnriched,
      pullRequestsPaginationComplete,
      releasesPaginationComplete,
      rateLimit: latestRateLimit,
    };
  }

  private async enrichRepositoryPullRequests(
    repoDoc: RepositoryDocument,
    latestRateLimit: RateLimitInfo | null,
  ): Promise<{
    pullRequestsEnriched: number;
    enrichmentStatus: RepositoryRecord['enrichmentStatus'];
    enrichmentNote: string | null;
    latestRateLimit: RateLimitInfo | null;
  }> {
    const latestMergedPrs = await PullRequestModel.find({
      repositoryId: repoDoc._id,
      mergedAtGh: { $ne: null },
    })
      .sort({ mergedAtGh: -1 })
      .limit(MAX_ENRICHED_PRS)
      .select({ number: 1, headSha: 1 })
      .lean();

    const existingEnrichments = await PrEnrichmentModel.find({
      repositoryId: repoDoc._id,
      prNumber: { $in: latestMergedPrs.map((p) => p.number) },
    })
      .select({ prNumber: 1, headSha: 1 })
      .lean();

    const alreadyEnrichedByNumber = new Map(
      existingEnrichments.map((item) => [item.prNumber, item.headSha ?? null]),
    );

    const targetsToEnrich = latestMergedPrs.filter((pr) => {
      if (!alreadyEnrichedByNumber.has(pr.number)) return true;
      const storedSha = alreadyEnrichedByNumber.get(pr.number);
      return Boolean(pr.headSha && storedSha && pr.headSha !== storedSha);
    });

    if (targetsToEnrich.length === 0) {
      return {
        pullRequestsEnriched: 0,
        enrichmentStatus: latestMergedPrs.length === 0 ? 'none' : 'complete',
        enrichmentNote: null,
        latestRateLimit,
      };
    }

    const enrichResult = await this.githubAdapter.enrichMergedPullRequests(
      repoDoc.owner,
      repoDoc.name,
      targetsToEnrich,
    );

    const pullRequestsEnriched = await bulkUpsertEnrichments(repoDoc._id, enrichResult.enriched);

    return {
      pullRequestsEnriched,
      enrichmentStatus: enrichResult.status,
      enrichmentNote: enrichResult.note,
      latestRateLimit: enrichResult.rateLimit ?? latestRateLimit,
    };
  }

  private async recordSyncSnapshotBestEffort(
    repoDoc: RepositoryDocument,
    capturedAt: Date,
    counts: {
      prsNotModified: boolean;
      releasesNotModified: boolean;
      pullRequestsUpserted: number;
      releasesUpserted: number;
      pullRequestsEnriched: number;
    },
  ): Promise<void> {
    try {
      const inputs = await this.loadAnalyticsInputs(repoDoc);
      const note =
        counts.prsNotModified && counts.releasesNotModified
          ? 'Conditional ETag 304 check'
          : `${counts.pullRequestsUpserted} PRs, ${counts.releasesUpserted} releases, ${counts.pullRequestsEnriched} enriched`;
      await SyncSnapshotModel.create({
        repositoryId: repoDoc._id,
        ...buildBaselineSyncSnapshotPayload(
          inputs.repository,
          inputs.pullRequests,
          inputs.enrichments,
          inputs.releases,
          inputs.annotations,
          inputs.objectives,
          inputs.extendedIntel,
          capturedAt,
          note,
        ),
      });
    } catch {
      return;
    }
  }

  async refreshRepositoryIntel(
    repoId: string,
    options: { scope: 'header' | 'flow' | 'verification' | 'contributors' | 'all'; force?: boolean },
  ): Promise<{
    repository: RepositoryRecord;
    extendedIntel: ExtendedRepoIntel;
    rateLimit: RateLimitInfo | null;
  }> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const { owner, name } = repoDoc;
    const force = Boolean(options.force);
    const scope = options.scope;

    let intelDoc = await RepositoryIntelModel.findOne({ repositoryId: repoDoc._id });
    if (!intelDoc) {
      intelDoc = new RepositoryIntelModel({ repositoryId: repoDoc._id });
    }

    let latestRateLimit: RateLimitInfo | null = repoDoc.rateLimit ?? null;

    if (scope === 'header' || scope === 'all') {
      const needsHeaderMeta =
        force || repoDoc.starsCount === null || repoDoc.languages.length === 0;
      if (needsHeaderMeta) {
        try {
          const metaRes = await this.githubAdapter.fetchRepositoryMetadata(owner, name);
          latestRateLimit = metaRes.rateLimit ?? latestRateLimit;
          if (metaRes.data) {
            Object.assign(repoDoc, toRepositoryMetadataFields(metaRes.data));
          }
          const langRes = await this.githubAdapter.fetchLanguages(owner, name);
          latestRateLimit = langRes.rateLimit ?? latestRateLimit;
          repoDoc.languages = langRes.languages;
        } catch (err) {
          if (!(err instanceof AppError && err.code === 'GITHUB_RATE_LIMITED')) {
            throw err;
          }
        }
      }
    }

    const refreshSection = async <
      T extends { fetchedAt: string | null; status: IntelSectionStatus },
    >(
      sectionScope: 'flow' | 'verification' | 'contributors',
      current: T | null | undefined,
      fetcher: () => Promise<{ intel: T; rateLimit: RateLimitInfo | null }>,
      shouldOverwrite: (status: IntelSectionStatus) => boolean,
      assign: (intel: T) => void,
    ): Promise<void> => {
      if (
        (scope !== sectionScope && scope !== 'all') ||
        isIntelSectionFresh(current?.fetchedAt, force)
      ) {
        return;
      }
      const res = await fetcher();
      latestRateLimit = res.rateLimit ?? latestRateLimit;
      if (shouldOverwrite(res.intel.status) || !current) {
        assign(res.intel);
      }
    };

    await refreshSection(
      'flow',
      intelDoc.openPrs,
      () => this.githubAdapter.fetchOpenPullRequestsIntel(owner, name),
      (status) => status === 'ok',
      (intel) => {
        intelDoc.openPrs = intel;
        intelDoc.markModified('openPrs');
      },
    );

    await refreshSection(
      'verification',
      intelDoc.verification,
      () =>
        this.githubAdapter.fetchVerificationIntel(
          owner,
          name,
          repoDoc.defaultBranch,
          repoDoc.isFork,
        ),
      (status) => status !== 'rate_limited',
      (intel) => {
        intelDoc.verification = intel;
        intelDoc.markModified('verification');
      },
    );

    await refreshSection(
      'contributors',
      intelDoc.contributorsAndIssues,
      () => this.githubAdapter.fetchContributorsAndIssuesIntel(owner, name),
      (status) => status !== 'rate_limited',
      (intel) => {
        intelDoc.contributorsAndIssues = intel;
        intelDoc.markModified('contributorsAndIssues');
      },
    );

    repoDoc.rateLimit = latestRateLimit;
    await Promise.all([repoDoc.save(), intelDoc.save()]);

    return {
      repository: toRepositoryRecord(repoDoc),
      extendedIntel: {
        openPrs: intelDoc.openPrs ?? null,
        verification: intelDoc.verification ?? null,
        contributorsAndIssues: intelDoc.contributorsAndIssues ?? null,
      },
      rateLimit: latestRateLimit,
    };
  }

  async deleteRepository(repoId: string): Promise<void> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const repositoryId = repoDoc._id;

    await Promise.all([
      PullRequestModel.deleteMany({ repositoryId }),
      PrEnrichmentModel.deleteMany({ repositoryId }),
      ReleaseModel.deleteMany({ repositoryId }),
      ReleaseAnnotationModel.deleteMany({ repositoryId }),
      DeliveryObjectiveModel.deleteMany({ repositoryId }),
      RepositoryIntelModel.deleteMany({ repositoryId }),
      SyncSnapshotModel.deleteMany({ repositoryId }),
      RepositoryModel.deleteOne({ _id: repositoryId }),
    ]);
  }

  async getRepositoryAnalytics(
    repoId: string,
    filters: AnalyticsFilters,
  ): Promise<RepositoryAnalyticsResult> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const inputs = await this.loadAnalyticsInputs(repoDoc);
    return AnalyticsCalculatorService.calculate({
      ...inputs,
      filters,
    });
  }

  async listObjectives(repoId: string): Promise<DeliveryObjectiveInput[]> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const docs = await DeliveryObjectiveModel.find({ repositoryId: repoDoc._id })
      .sort({ createdAt: 1 })
      .lean();
    return docs.map(toObjectiveInput);
  }

  async createObjective(
    repoId: string,
    payload: {
      metricKey: ObjectiveMetricKey;
      label?: string;
      targetValue: number;
      comparator?: ObjectiveComparator;
      notes?: string;
    },
  ): Promise<DeliveryObjectiveInput> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const meta = OBJECTIVE_METRIC_META[payload.metricKey];

    const created = await DeliveryObjectiveModel.create({
      repositoryId: repoDoc._id,
      metricKey: payload.metricKey,
      label: payload.label || meta.defaultLabel,
      targetValue: payload.targetValue,
      comparator: payload.comparator ?? meta.defaultComparator,
      notes: payload.notes ?? '',
    });

    return toObjectiveInput(created);
  }

  async updateObjective(
    repoId: string,
    objectiveId: string,
    payload: {
      label?: string;
      targetValue?: number;
      comparator?: ObjectiveComparator;
      notes?: string;
    },
  ): Promise<DeliveryObjectiveInput> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const updated = await DeliveryObjectiveModel.findOneAndUpdate(
      { _id: objectiveId, repositoryId: repoDoc._id },
      { $set: payload },
      { new: true, runValidators: true },
    );

    if (!updated) {
      throw AppError.notFound(`Delivery objective "${objectiveId}" not found for this repository.`);
    }

    return toObjectiveInput(updated);
  }

  async deleteObjective(repoId: string, objectiveId: string): Promise<void> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const deleted = await DeliveryObjectiveModel.findOneAndDelete({
      _id: objectiveId,
      repositoryId: repoDoc._id,
    });

    if (!deleted) {
      throw AppError.notFound(`Delivery objective "${objectiveId}" not found for this repository.`);
    }
  }

  async listAnnotations(repoId: string): Promise<ReleaseAnnotationInput[]> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const docs = await ReleaseAnnotationModel.find({ repositoryId: repoDoc._id })
      .sort({ updatedAt: -1 })
      .lean();
    return docs.map(toAnnotationInput);
  }

  async upsertReleaseAnnotation(
    repoId: string,
    githubReleaseId: number,
    payload: {
      classification: ReleaseClassification;
      note: string;
      updatedBy: string;
    },
  ): Promise<ReleaseAnnotationInput> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const release = await ReleaseModel.findOne({
      repositoryId: repoDoc._id,
      githubReleaseId,
    }).lean();

    if (!release) {
      throw AppError.notFound(
        `Release "${githubReleaseId}" was not found for repository "${repoDoc.fullName}".`,
      );
    }

    const updated = await ReleaseAnnotationModel.findOneAndUpdate(
      { repositoryId: repoDoc._id, githubReleaseId },
      {
        $set: {
          tagName: release.tagName,
          classification: payload.classification,
          note: payload.note,
          updatedBy: payload.updatedBy,
        },
      },
      { new: true, upsert: true, runValidators: true },
    );

    return toAnnotationInput(updated);
  }

  async deleteReleaseAnnotation(repoId: string, githubReleaseId: number): Promise<void> {
    const repoDoc = await this.getRepoDocOrThrow(repoId);
    const deleted = await ReleaseAnnotationModel.findOneAndDelete({
      repositoryId: repoDoc._id,
      githubReleaseId,
    });
    if (!deleted) {
      throw AppError.notFound(
        `Release annotation for release "${githubReleaseId}" was not found.`,
      );
    }
  }
}
