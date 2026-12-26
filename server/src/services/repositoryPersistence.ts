import type mongoose from 'mongoose';
import {
  computeCycleTimeHours,
  extractLinkedPrNumbers,
  isBotAccount,
  isRevertPullRequest,
  parseTagStream,
} from '../domain/tagStream.js';
import type {
  DeliveryObjectiveInput,
  ExtendedRepoIntel,
  PrEnrichmentInput,
  PullRequestInput,
  ReleaseAnnotationInput,
  ReleaseInput,
  RepositoryRecord,
} from '../domain/types.js';
import {
  PrEnrichmentModel,
  PullRequestModel,
  ReleaseModel,
  type RepositoryDocument,
} from '../models/index.js';
import { AnalyticsCalculatorService } from './AnalyticsCalculatorService.js';
import type { GitHubRepoMetadata } from './GitHubAdapterService.js';

export function toRepositoryRecord(doc: RepositoryDocument): RepositoryRecord {
  return {
    id: String(doc._id),
    fullName: doc.fullName,
    owner: doc.owner,
    name: doc.name,
    htmlUrl: doc.htmlUrl,
    description: doc.description ?? null,
    defaultBranch: doc.defaultBranch,
    language: doc.language ?? null,
    homepage: doc.homepage ?? null,
    licenseName: doc.licenseName ?? null,
    topics: Array.isArray(doc.topics) ? doc.topics : [],
    starsCount: doc.starsCount ?? null,
    forksCount: doc.forksCount ?? null,
    openIssuesCount: doc.openIssuesCount ?? null,
    sizeKb: doc.sizeKb ?? null,
    isArchived: Boolean(doc.isArchived),
    isFork: Boolean(doc.isFork),
    createdAtGh: doc.createdAtGh ?? null,
    pushedAtGh: doc.pushedAtGh ?? null,
    languages: Array.isArray(doc.languages)
      ? doc.languages.map((l) => ({ name: l.name, bytes: l.bytes, pct: l.pct }))
      : [],
    profileType: doc.profileType,
    profileLabel: doc.profileLabel,
    profileContext: doc.profileContext,
    coreQuestion: doc.coreQuestion,
    syncStatus: doc.syncStatus,
    enrichmentStatus: doc.enrichmentStatus,
    enrichmentNote: doc.enrichmentNote ?? null,
    isPreseeded: doc.isPreseeded,
    lastSyncedAt: doc.lastSyncedAt ?? null,
    snapshotCapturedAt: doc.snapshotCapturedAt ?? null,
    lastSyncError: doc.lastSyncError ?? null,
    rateLimit: doc.rateLimit ?? null,
  };
}

export function toRepositoryMetadataFields(meta: GitHubRepoMetadata) {
  return {
    description: meta.description,
    defaultBranch: meta.defaultBranch,
    language: meta.language,
    htmlUrl: meta.htmlUrl,
    homepage: meta.homepage ?? null,
    licenseName: meta.licenseName ?? null,
    topics: meta.topics ?? [],
    starsCount: meta.starsCount ?? null,
    forksCount: meta.forksCount ?? null,
    openIssuesCount: meta.openIssuesCount ?? null,
    sizeKb: meta.sizeKb ?? null,
    isArchived: Boolean(meta.isArchived),
    isFork: Boolean(meta.isFork),
    createdAtGh: meta.createdAtGh ? new Date(meta.createdAtGh) : null,
    pushedAtGh: meta.pushedAtGh ? new Date(meta.pushedAtGh) : null,
  };
}

export async function bulkUpsertPullRequests(
  repositoryId: mongoose.Types.ObjectId,
  prs: PullRequestInput[],
): Promise<number> {
  if (prs.length === 0) {
    return 0;
  }

  const ops = prs.map((pr) => ({
    updateOne: {
      filter: { repositoryId, number: pr.number },
      update: {
        $set: {
          title: pr.title,
          state: pr.state,
          authorLogin: pr.authorLogin,
          authorType: pr.authorType,
          isBot: pr.isBot ?? isBotAccount(pr.authorLogin, pr.authorType),
          htmlUrl: pr.htmlUrl,
          createdAtGh: new Date(pr.createdAtGh),
          updatedAtGh: pr.updatedAtGh ? new Date(pr.updatedAtGh) : null,
          closedAtGh: pr.closedAtGh ? new Date(pr.closedAtGh) : null,
          mergedAtGh: pr.mergedAtGh ? new Date(pr.mergedAtGh) : null,
          headSha: pr.headSha ?? null,
          baseRef: pr.baseRef ?? null,
          headRef: pr.headRef ?? null,
          labels: pr.labels ?? [],
          cycleTimeHours:
            pr.cycleTimeHours ?? computeCycleTimeHours(pr.createdAtGh, pr.mergedAtGh),
          isRevertHeuristic:
            pr.isRevertHeuristic ?? isRevertPullRequest(pr.title, pr.headRef, pr.labels),
          linkedPrNumbers: pr.linkedPrNumbers ?? extractLinkedPrNumbers(pr.title),
        },
      },
      upsert: true,
    },
  }));

  const writeRes = await PullRequestModel.bulkWrite(ops, { ordered: false });
  return writeRes.upsertedCount + writeRes.modifiedCount;
}

export async function bulkUpsertEnrichments(
  repositoryId: mongoose.Types.ObjectId,
  enrichments: PrEnrichmentInput[],
  fallbackEnrichedAt?: Date,
): Promise<number> {
  if (enrichments.length === 0) {
    return 0;
  }

  const defaultEnrichedAt = fallbackEnrichedAt ?? new Date();
  const ops = enrichments.map((item) => ({
    updateOne: {
      filter: { repositoryId, prNumber: item.prNumber },
      update: {
        $set: {
          headSha: item.headSha ?? null,
          additions: item.additions,
          deletions: item.deletions,
          changedFiles: item.changedFiles,
          commitsCount: item.commitsCount ?? null,
          mergedByLogin: item.mergedByLogin ?? null,
          isSelfMerged: item.isSelfMerged ?? null,
          commentsCount: item.commentsCount ?? null,
          reviewCommentsCount: item.reviewCommentsCount ?? null,
          ciStatus: item.ciStatus,
          ciTotalCount: item.ciTotalCount,
          ciPassedCount: item.ciPassedCount,
          ciFailedCount: item.ciFailedCount,
          ciPendingCount: item.ciPendingCount,
          checkRuns: item.checkRuns,
          fetchStatus: item.fetchStatus ?? 'complete',
          errorNote: item.errorNote ?? null,
          enrichedAt: item.enrichedAt ? new Date(item.enrichedAt) : defaultEnrichedAt,
        },
      },
      upsert: true,
    },
  }));

  const writeRes = await PrEnrichmentModel.bulkWrite(ops, { ordered: false });
  return writeRes.upsertedCount + writeRes.modifiedCount;
}

export async function bulkUpsertReleases(
  repositoryId: mongoose.Types.ObjectId,
  releases: ReleaseInput[],
): Promise<number> {
  if (releases.length === 0) {
    return 0;
  }

  const ops = releases.map((rel) => ({
    updateOne: {
      filter: { repositoryId, githubReleaseId: rel.githubReleaseId },
      update: {
        $set: {
          tagName: rel.tagName,
          tagStream: rel.tagStream ?? parseTagStream(rel.tagName),
          name: rel.name ?? null,
          body: rel.body ?? '',
          htmlUrl: rel.htmlUrl,
          authorLogin: rel.authorLogin ?? null,
          draft: rel.draft,
          prerelease: rel.prerelease,
          createdAtGh: new Date(rel.createdAtGh),
          publishedAtGh: rel.publishedAtGh ? new Date(rel.publishedAtGh) : null,
        },
      },
      upsert: true,
    },
  }));

  const writeRes = await ReleaseModel.bulkWrite(ops, { ordered: false });
  return writeRes.upsertedCount + writeRes.modifiedCount;
}

export function buildBaselineSyncSnapshotPayload(
  repoRecord: RepositoryRecord,
  prs: PullRequestInput[],
  enrichments: PrEnrichmentInput[],
  releases: ReleaseInput[],
  annotations: ReleaseAnnotationInput[],
  objectives: DeliveryObjectiveInput[],
  intel: ExtendedRepoIntel | null,
  capturedAt: Date,
  note: string,
) {
  const baseline = AnalyticsCalculatorService.calculate({
    repository: repoRecord,
    pullRequests: prs,
    enrichments,
    releases,
    annotations,
    objectives,
    extendedIntel: intel,
    filters: {
      windowDays: 90,
      excludeBots: true,
      tagStream: 'all',
      includePrereleases: false,
    },
    referenceDate: capturedAt,
  });

  return {
    capturedAt,
    syncStatus: repoRecord.syncStatus,
    enrichmentStatus: repoRecord.enrichmentStatus,
    mergedPrsCount: baseline.counts.mergedPullRequestsInWindow,
    medianCycleTimeHours: baseline.metrics.medianPrCycleTimeHours.value,
    p90CycleTimeHours: baseline.metrics.p90PrCycleTimeHours.value,
    medianPrSizeLines: baseline.metrics.medianPrSizeLines.value,
    ciPassRatePct: baseline.metrics.ciPassRatePct.value,
    releaseIntervalDays: baseline.metrics.releaseIntervalDays.value,
    topContributorSharePct: baseline.metrics.topContributorSharePct.value,
    note,
  };
}
