import { describe, expect, it } from 'vitest';
import { computeMedian, computePercentile, roundTo } from '../domain/stats.js';
import {
  extractLinkedPrNumbers,
  isBotAccount,
  isRevertPullRequest,
  parseTagStream,
} from '../domain/tagStream.js';
import type {
  AnalyticsFilters,
  PrEnrichmentInput,
  PullRequestInput,
  ReleaseInput,
  RepositoryRecord,
} from '../domain/types.js';
import { AnalyticsCalculatorService } from '../services/AnalyticsCalculatorService.js';
import { parseGitHubRepoIdentifier } from '../services/GitHubAdapterService.js';

const REFERENCE_DATE = new Date('2026-12-26T12:00:00Z');

function makeRepo(overrides: Partial<RepositoryRecord> = {}): RepositoryRecord {
  return {
    id: 'repo-1',
    fullName: 'acme/demo',
    owner: 'acme',
    name: 'demo',
    htmlUrl: 'https://github.com/acme/demo',
    description: 'Demo repository',
    defaultBranch: 'main',
    language: 'TypeScript',
    homepage: null,
    licenseName: 'MIT',
    topics: [],
    starsCount: 120,
    forksCount: 15,
    openIssuesCount: 4,
    sizeKb: 1024,
    isArchived: false,
    isFork: false,
    createdAtGh: '2025-01-01T00:00:00Z',
    pushedAtGh: REFERENCE_DATE.toISOString(),
    languages: [{ name: 'TypeScript', bytes: 1000, pct: 100 }],
    profileType: 'custom',
    profileLabel: 'Public Repository',
    profileContext: 'Test context',
    coreQuestion: 'Test question',
    syncStatus: 'synced',
    enrichmentStatus: 'complete',
    enrichmentNote: null,
    isPreseeded: false,
    lastSyncedAt: REFERENCE_DATE,
    snapshotCapturedAt: REFERENCE_DATE,
    lastSyncError: null,
    rateLimit: null,
    ...overrides,
  };
}

function makeMergedPr(
  number: number,
  hoursToMerge: number,
  daysAgo = 1,
  overrides: Partial<PullRequestInput> = {},
): PullRequestInput {
  const merged = new Date(REFERENCE_DATE.getTime() - daysAgo * 86_400_000);
  const created = new Date(merged.getTime() - hoursToMerge * 3_600_000);
  return {
    number,
    title: `PR #${number}`,
    state: 'closed',
    authorLogin: 'alice',
    authorType: 'User',
    htmlUrl: `https://github.com/acme/demo/pull/${number}`,
    createdAtGh: created,
    mergedAtGh: merged,
    closedAtGh: merged,
    labels: [],
    ...overrides,
  };
}

function makeEnrichment(
  prNumber: number,
  additions: number,
  deletions: number,
  changedFiles = 3,
  ciStatus: PrEnrichmentInput['ciStatus'] = 'pass',
): PrEnrichmentInput {
  return {
    prNumber,
    additions,
    deletions,
    changedFiles,
    ciStatus,
    ciTotalCount: ciStatus === 'none' ? 0 : 2,
    ciPassedCount: ciStatus === 'pass' ? 2 : 0,
    ciFailedCount: ciStatus === 'fail' ? 1 : 0,
    ciPendingCount: ciStatus === 'pending' ? 1 : 0,
    checkRuns:
      ciStatus === 'none'
        ? []
        : [
            {
              name: 'test',
              status: ciStatus === 'pending' ? 'in_progress' : 'completed',
              conclusion: ciStatus === 'pass' ? 'success' : ciStatus === 'fail' ? 'failure' : null,
              htmlUrl: null,
            },
          ],
  };
}

const DEFAULT_FILTERS: AnalyticsFilters = {
  windowDays: 90,
  excludeBots: true,
  tagStream: 'all',
  includePrereleases: false,
};

describe('stats helpers (computeMedian, computePercentile, roundTo)', () => {
  it('computes median for empty, odd, and even numeric arrays', () => {
    expect(computeMedian([])).toBeNull();
    expect(computeMedian([42])).toBe(42);
    expect(computeMedian([10, 2, 6])).toBe(6);
    expect(computeMedian([10, 2, 6, 8])).toBe(7);
  });

  it('computes linear-interpolated percentiles, ignores non-finite values, and clamps bounds', () => {
    expect(computePercentile([], 0.9)).toBeNull();
    expect(computePercentile([Number.NaN, Number.POSITIVE_INFINITY], 0.5)).toBeNull();
    expect(computePercentile([7], 0.9)).toBe(7);
    expect(computePercentile([10, 20, 30, 40, 50], 0)).toBe(10);
    expect(computePercentile([10, 20, 30, 40, 50], -0.5)).toBe(10);
    expect(computePercentile([10, 20, 30, 40, 50], 1)).toBe(50);
    expect(computePercentile([10, 20, 30, 40, 50], 1.5)).toBe(50);
    expect(computePercentile([40, 10, Number.NaN, 30, 20], 0.9)).toBe(37);
  });

  it('rounds values to default and custom decimal precisions', () => {
    expect(roundTo(3.14159)).toBe(3.14);
    expect(roundTo(3.14159, 0)).toBe(3);
    expect(roundTo(3.14159, 1)).toBe(3.1);
    expect(roundTo(3.14159, 3)).toBe(3.142);
    expect(roundTo(-2.346, 2)).toBe(-2.35);
  });
});

describe('parseGitHubRepoIdentifier', () => {
  it('parses owner/repo slugs and github.com URLs into normalized identifiers', () => {
    expect(parseGitHubRepoIdentifier('ViteJS/Vite')).toEqual({
      owner: 'ViteJS',
      name: 'Vite',
      fullName: 'vitejs/vite',
    });
    expect(parseGitHubRepoIdentifier('https://github.com/acme/widgets.git/')).toEqual({
      owner: 'acme',
      name: 'widgets',
      fullName: 'acme/widgets',
    });
    expect(parseGitHubRepoIdentifier('github.com/acme/my-repo_1.0/pulls')).toEqual({
      owner: 'acme',
      name: 'my-repo_1.0',
      fullName: 'acme/my-repo_1.0',
    });
  });

  it('rejects empty inputs, non-GitHub hosts, missing segments, and invalid characters', () => {
    expect(() => parseGitHubRepoIdentifier('   ')).toThrow(/cannot be empty/i);
    expect(() => parseGitHubRepoIdentifier('https://gitlab.com/acme/widgets')).toThrow(/github\.com/i);
    expect(() => parseGitHubRepoIdentifier('only-owner')).toThrow(/owner\/repo/i);
    expect(() => parseGitHubRepoIdentifier('../secret')).toThrow(/unsupported characters/i);
    expect(() => parseGitHubRepoIdentifier('acme/bad$repo')).toThrow(/unsupported characters/i);
  });
});

describe('domain helpers (tagStream, bots, reverts)', () => {
  it('parses monorepo release tag prefixes cleanly', () => {
    expect(parseTagStream('v8.4.6')).toBe('core');
    expect(parseTagStream('v1.3.5-beta.1')).toBe('core');
    expect(parseTagStream('0.4.0')).toBe('core');
    expect(parseTagStream('plugin-legacy@8.2.7')).toBe('plugin-legacy');
    expect(parseTagStream('@vitejs/plugin-react@4.3.0')).toBe('@vitejs/plugin-react');
    expect(parseTagStream('cli/v2.1.0')).toBe('cli');
  });

  it('detects automated dependency bots', () => {
    expect(isBotAccount('dependabot[bot]', 'Bot')).toBe(true);
    expect(isBotAccount('renovate[bot]', 'User')).toBe(true);
    expect(isBotAccount('github-actions[bot]', 'Bot')).toBe(true);
    expect(isBotAccount('alice', 'User')).toBe(false);
  });

  it('detects revert/corrective heuristics in titles, branch names, labels, and extracts linked PRs', () => {
    expect(isRevertPullRequest('Revert "feat: add cache (#1234)"')).toBe(true);
    expect(extractLinkedPrNumbers('Revert "feat: add cache (#1234)"')).toEqual([1234]);
    expect(isRevertPullRequest('Rollback broken migration')).toBe(true);
    expect(isRevertPullRequest('Fix layout issue', 'revert-123-fix-layout')).toBe(true);
    expect(isRevertPullRequest('Emergency patch', 'main', ['hotfix'])).toBe(true);
    expect(isRevertPullRequest('feat: support theme toggle')).toBe(false);
  });
});

describe('AnalyticsCalculatorService', () => {
  it('computes even-length median PR cycle time and excludes closed-unmerged PRs', () => {
    const prs: PullRequestInput[] = [
      makeMergedPr(1, 2, 1),
      makeMergedPr(2, 4, 2),
      makeMergedPr(3, 8, 3),
      makeMergedPr(4, 14, 4),
      makeMergedPr(5, 20, 5),
      makeMergedPr(6, 100, 6),
      {
        number: 7,
        title: 'Abandoned draft PR',
        state: 'closed',
        authorLogin: 'bob',
        authorType: 'User',
        htmlUrl: 'https://github.com/acme/demo/pull/7',
        createdAtGh: new Date('2026-12-01T00:00:00Z'),
        closedAtGh: new Date('2026-12-10T00:00:00Z'),
        mergedAtGh: null,
      },
    ];

    const result = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: [],
      releases: [],
      annotations: [],
      objectives: [],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });

    expect(result.counts.mergedPullRequestsInWindow).toBe(6);
    expect(result.counts.closedUnmergedInWindow).toBe(1);
    expect(result.metrics.medianPrCycleTimeHours.status).toBe('ok');
    expect(result.metrics.medianPrCycleTimeHours.value).toBe(11);
    expect(result.metrics.medianPrCycleTimeHours.sampleSize).toBe(6);
    expect(result.metrics.medianPrCycleTimeHours.provenance).toBe('Observed');
  });

  it('enforces insufficient-sample status when fewer than 5 merged PRs exist in window', () => {
    const prs = [
      makeMergedPr(1, 2, 1),
      makeMergedPr(2, 4, 2),
      makeMergedPr(3, 6, 3),
      makeMergedPr(4, 8, 4),
      makeMergedPr(5, 10, 120),
    ];

    const result = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: [makeEnrichment(1, 50, 10)],
      releases: [],
      annotations: [],
      objectives: [
        {
          id: 'obj-1',
          metricKey: 'median_pr_cycle_time_hours',
          label: 'Fast review',
          targetValue: 24,
          comparator: 'lte',
        },
      ],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });

    expect(result.counts.mergedPullRequestsInWindow).toBe(4);
    expect(result.metrics.medianPrCycleTimeHours.status).toBe('insufficient_sample');
    expect(result.metrics.medianPrCycleTimeHours.value).toBeNull();
    expect(result.metrics.medianPrCycleTimeHours.displayValue).toBe('Insufficient PR sample');
    expect(result.metrics.medianPrSizeLines.status).toBe('insufficient_sample');
    expect(result.objectives[0]?.status).toBe('insufficient_data');
  });

  it('supports bot exclusion toggle cleanly', () => {
    const prs = [
      makeMergedPr(1, 10, 1),
      makeMergedPr(2, 12, 2),
      makeMergedPr(3, 14, 3),
      makeMergedPr(4, 16, 4),
      makeMergedPr(5, 18, 5),
      makeMergedPr(6, 1, 1, { authorLogin: 'dependabot[bot]', authorType: 'Bot' }),
      makeMergedPr(7, 1, 1, { authorLogin: 'renovate[bot]', authorType: 'Bot' }),
    ];

    const excluded = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: [],
      releases: [],
      annotations: [],
      objectives: [],
      filters: { ...DEFAULT_FILTERS, excludeBots: true },
      referenceDate: REFERENCE_DATE,
    });
    expect(excluded.counts.excludedBotPullRequests).toBe(2);
    expect(excluded.counts.mergedPullRequestsInWindow).toBe(5);
    expect(excluded.metrics.medianPrCycleTimeHours.value).toBe(14);

    const included = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: [],
      releases: [],
      annotations: [],
      objectives: [],
      filters: { ...DEFAULT_FILTERS, excludeBots: false },
      referenceDate: REFERENCE_DATE,
    });
    expect(included.counts.excludedBotPullRequests).toBe(0);
    expect(included.counts.mergedPullRequestsInWindow).toBe(7);
    expect(included.metrics.medianPrCycleTimeHours.value).toBe(12);
  });

  it('groups releases by monorepo tag stream and handles zero/single release repos safely', () => {
    const zeroResult = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: [],
      enrichments: [],
      releases: [],
      annotations: [],
      objectives: [],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });
    expect(zeroResult.metrics.releaseIntervalDays.status).toBe('no_data');
    expect(zeroResult.metrics.releaseIntervalDays.value).toBeNull();

    const singleRelease: ReleaseInput[] = [
      {
        githubReleaseId: 100,
        tagName: 'v1.0.0',
        htmlUrl: 'https://github.com/acme/demo/releases/tag/v1.0.0',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-20T00:00:00Z'),
        publishedAtGh: new Date('2026-12-20T00:00:00Z'),
      },
    ];
    const singleResult = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: [],
      enrichments: [],
      releases: singleRelease,
      annotations: [],
      objectives: [],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });
    expect(singleResult.metrics.releaseIntervalDays.status).toBe('insufficient_sample');
    expect(singleResult.metrics.releaseIntervalDays.value).toBeNull();

    const monorepoReleases: ReleaseInput[] = [
      {
        githubReleaseId: 1,
        tagName: 'v8.0.0',
        htmlUrl: 'https://example.com/1',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-01T00:00:00Z'),
        publishedAtGh: new Date('2026-12-01T00:00:00Z'),
      },
      {
        githubReleaseId: 2,
        tagName: 'plugin-legacy@1.0.0',
        htmlUrl: 'https://example.com/2',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-02T00:00:00Z'),
        publishedAtGh: new Date('2026-12-02T00:00:00Z'),
      },
      {
        githubReleaseId: 3,
        tagName: 'v8.1.0',
        htmlUrl: 'https://example.com/3',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-11T00:00:00Z'),
        publishedAtGh: new Date('2026-12-11T00:00:00Z'),
      },
      {
        githubReleaseId: 4,
        tagName: 'v8.2.0-beta.1',
        htmlUrl: 'https://example.com/4',
        draft: false,
        prerelease: true,
        createdAtGh: new Date('2026-12-12T00:00:00Z'),
        publishedAtGh: new Date('2026-12-12T00:00:00Z'),
      },
    ];

    const coreOnly = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: [],
      enrichments: [],
      releases: monorepoReleases,
      annotations: [],
      objectives: [],
      filters: { ...DEFAULT_FILTERS, tagStream: 'core', includePrereleases: false },
      referenceDate: REFERENCE_DATE,
    });
    expect(coreOnly.availableTagStreams).toEqual(['core', 'plugin-legacy']);
    expect(coreOnly.counts.filteredReleasesInWindow).toBe(2);
    expect(coreOnly.metrics.releaseIntervalDays.value).toBe(10);
  });

  it('caps sampled PR size enrichment at 15 PRs, evaluates Pass/Breach objectives, and keeps Production Stability unavailable', () => {
    const prs = Array.from({ length: 20 }, (_, idx) =>
      makeMergedPr(idx + 1, 6, idx + 1, {
        title: idx === 0 ? 'Revert "bad commit"' : `Feature ${idx + 1}`,
      }),
    );
    const enrichments = Array.from({ length: 20 }, (_, idx) =>
      makeEnrichment(idx + 1, 80, 20, 4, idx === 1 ? 'fail' : 'pass'),
    );

    const result = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments,
      releases: [
        {
          githubReleaseId: 501,
          tagName: 'v1.0.1',
          body: 'Hotfix notes',
          htmlUrl: 'https://example.com/501',
          draft: false,
          prerelease: false,
          createdAtGh: new Date('2026-12-20T00:00:00Z'),
          publishedAtGh: new Date('2026-12-20T00:00:00Z'),
        },
      ],
      annotations: [
        {
          githubReleaseId: 501,
          tagName: 'v1.0.1',
          classification: 'Hotfix',
          note: 'Patched config issue',
        },
      ],
      objectives: [
        {
          id: 'o1',
          metricKey: 'median_pr_cycle_time_hours',
          label: 'Cycle <= 12h',
          targetValue: 12,
          comparator: 'lte',
        },
        {
          id: 'o2',
          metricKey: 'median_pr_size_lines',
          label: 'Size <= 50 lines',
          targetValue: 50,
          comparator: 'lte',
        },
      ],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });

    expect(result.metrics.medianPrSizeLines.sampleSize).toBe(15);
    expect(result.metrics.medianPrSizeLines.value).toBe(100);
    expect(result.metrics.medianPrSizeLines.provenance).toBe('Observed (Sampled)');
    expect(result.metrics.revertHeuristicPrs.value).toBe(1);
    expect(result.metrics.correctiveAnnotatedReleases.value).toBe(1);
    expect(result.metrics.ciPassRatePct.value).toBe(93.3);
    expect(result.metrics.deploymentReworkRate.status).toBe('unavailable');
    expect(result.metrics.deploymentReworkRate.provenance).toBe('Requires Deployment Telemetry');
    expect(result.metrics.failedDeploymentRecoveryTime.status).toBe('unavailable');

    expect(result.objectives.find((o) => o.id === 'o1')?.status).toBe('pass');
    expect(result.objectives.find((o) => o.id === 'o2')?.status).toBe('breach');
  });

  it('computes p90 cycle time, rejection rate, rapid <24h follow-up releases, and bus factor objective', () => {
    const prs: PullRequestInput[] = [
      makeMergedPr(1, 2, 1),
      makeMergedPr(2, 4, 2),
      makeMergedPr(3, 6, 3),
      makeMergedPr(4, 8, 4),
      makeMergedPr(5, 10, 5),
      makeMergedPr(6, 12, 6),
      makeMergedPr(7, 14, 7),
      makeMergedPr(8, 16, 8),
      makeMergedPr(9, 18, 9),
      makeMergedPr(10, 100, 10),
      {
        number: 11,
        title: 'Closed unmerged 1',
        state: 'closed',
        authorLogin: 'bob',
        authorType: 'User',
        htmlUrl: 'https://github.com/acme/demo/pull/11',
        createdAtGh: new Date('2026-12-01T00:00:00Z'),
        closedAtGh: new Date('2026-12-10T00:00:00Z'),
        mergedAtGh: null,
      },
      {
        number: 12,
        title: 'Closed unmerged 2',
        state: 'closed',
        authorLogin: 'bob',
        authorType: 'User',
        htmlUrl: 'https://github.com/acme/demo/pull/12',
        createdAtGh: new Date('2026-12-02T00:00:00Z'),
        closedAtGh: new Date('2026-12-11T00:00:00Z'),
        mergedAtGh: null,
      },
    ];
    const releases: ReleaseInput[] = [
      {
        githubReleaseId: 10,
        tagName: 'v2.0.0',
        htmlUrl: 'https://example.com/10',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-20T00:00:00Z'),
        publishedAtGh: new Date('2026-12-20T00:00:00Z'),
      },
      {
        githubReleaseId: 11,
        tagName: 'v2.0.1',
        htmlUrl: 'https://example.com/11',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-20T12:00:00Z'),
        publishedAtGh: new Date('2026-12-20T12:00:00Z'),
      },
    ];

    const result = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: [],
      releases,
      annotations: [],
      objectives: [
        {
          id: 'bf-1',
          metricKey: 'top_contributor_share_pct',
          label: 'Bus factor <= 50%',
          targetValue: 50,
          comparator: 'lte',
        },
      ],
      extendedIntel: {
        openPrs: null,
        verification: null,
        contributorsAndIssues: {
          fetchedAt: REFERENCE_DATE.toISOString(),
          status: 'ok',
          errorNote: null,
          contributors: [],
          top1SharePct: 68.4,
          top3SharePct: 91.2,
          sampledContributorsCount: 5,
          participation: {
            status: 'available',
            all52w: [],
            owner52w: [],
            community52w: [],
            ownerTotal: 100,
            communityTotal: 20,
            ownerSharePct: 83.3,
          },
          issues: {
            openSampledCount: 5,
            closedRecentCount: 10,
            bugOpenCount: 2,
            bugPct: 40,
            medianCloseHours: 14,
            untriagedOldest: [],
          },
        },
      },
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });

    expect(result.metrics.p90PrCycleTimeHours.status).toBe('ok');
    expect(result.metrics.p90PrCycleTimeHours.value).toBe(26.2);
    expect(result.metrics.prRejectionRatePct.value).toBe(16.7);
    expect(result.metrics.rapidFollowUpReleases.value).toBe(1);
    expect(result.metrics.topContributorSharePct.value).toBe(68.4);
    expect(result.objectives[0]?.status).toBe('breach');
  });

  it('computes review rigor metrics (selfMergedPrRatePct & uncommentedMergeRatePct) with legacy no_data fallbacks', () => {
    const prs: PullRequestInput[] = [
      makeMergedPr(1, 4, 1, { authorLogin: 'alice' }),
      makeMergedPr(2, 6, 2, { authorLogin: 'bob' }),
      makeMergedPr(3, 8, 3, { authorLogin: 'carol' }),
      makeMergedPr(4, 10, 4, { authorLogin: 'dave' }),
      makeMergedPr(5, 12, 5, { authorLogin: 'erin' }),
    ];

    // Legacy snapshot enrichments without merger/comment fields
    const legacyResult = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: prs.map((p) => makeEnrichment(p.number, 20, 5)),
      releases: [],
      annotations: [],
      objectives: [],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });

    expect(legacyResult.metrics.selfMergedPrRatePct?.status).toBe('no_data');
    expect(legacyResult.metrics.selfMergedPrRatePct?.value).toBeNull();
    expect(legacyResult.metrics.selfMergedPrRatePct?.displayValue).toBe('Sync to sample');
    expect(legacyResult.metrics.uncommentedMergeRatePct?.status).toBe('no_data');
    expect(legacyResult.metrics.uncommentedMergeRatePct?.value).toBeNull();
    expect(legacyResult.metrics.uncommentedMergeRatePct?.displayValue).toBe('Sync to sample');

    // Populated enrichments (including fallback inference from mergedByLogin when isSelfMerged is omitted)
    const populatedEnrichments: PrEnrichmentInput[] = [
      {
        ...makeEnrichment(1, 20, 5),
        mergedByLogin: 'alice',
        isSelfMerged: true,
        commentsCount: 0,
        reviewCommentsCount: 0,
      },
      {
        ...makeEnrichment(2, 30, 10),
        mergedByLogin: 'BOB', // case-insensitive inference when isSelfMerged is null
        isSelfMerged: null,
        commentsCount: 2,
        reviewCommentsCount: 0,
      },
      {
        ...makeEnrichment(3, 15, 5),
        mergedByLogin: 'alice',
        isSelfMerged: false,
        commentsCount: 0,
        reviewCommentsCount: 3,
      },
      {
        ...makeEnrichment(4, 25, 8),
        mergedByLogin: 'alice',
        isSelfMerged: false,
        commentsCount: 0,
        reviewCommentsCount: 0,
      },
    ];

    const populated = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: populatedEnrichments,
      releases: [],
      annotations: [],
      objectives: [],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });

    expect(populated.metrics.selfMergedPrRatePct).toMatchObject({
      status: 'ok',
      value: 50,
      displayValue: '50%',
      sampleSize: 4,
      evidenceType: 'pull_requests',
      evidenceIds: [1, 2],
    });
    expect(populated.metrics.uncommentedMergeRatePct).toMatchObject({
      status: 'ok',
      value: 50,
      displayValue: '50%',
      sampleSize: 4,
      evidenceType: 'pull_requests',
      evidenceIds: [1, 4],
    });

    const pr2Evidence = populated.evidence.pullRequests.find((p) => p.number === 2);
    expect(pr2Evidence?.enrichment).toMatchObject({
      mergedByLogin: 'BOB',
      isSelfMerged: true,
      commentsCount: 2,
      reviewCommentsCount: 0,
    });
  });

  it('populates ReleaseEvidence intervalHoursFromPrevious and isRapidFollowUp per tag stream', () => {
    const releases: ReleaseInput[] = [
      {
        githubReleaseId: 101,
        tagName: 'v1.0.0',
        htmlUrl: 'https://example.com/101',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-10T00:00:00Z'),
        publishedAtGh: new Date('2026-12-10T00:00:00Z'),
      },
      {
        githubReleaseId: 102,
        tagName: 'v1.0.1',
        htmlUrl: 'https://example.com/102',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-10T06:30:00Z'),
        publishedAtGh: new Date('2026-12-10T06:30:00Z'), // 6.5h later -> rapid follow-up
      },
      {
        githubReleaseId: 103,
        tagName: 'v1.1.0',
        htmlUrl: 'https://example.com/103',
        draft: false,
        prerelease: false,
        createdAtGh: new Date('2026-12-13T06:30:00Z'),
        publishedAtGh: new Date('2026-12-13T06:30:00Z'), // 72h later -> normal cadence
      },
    ];

    const result = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: [],
      enrichments: [],
      releases,
      annotations: [],
      objectives: [],
      filters: DEFAULT_FILTERS,
      referenceDate: REFERENCE_DATE,
    });

    const rel103 = result.evidence.releases.find((r) => r.githubReleaseId === 103);
    const rel102 = result.evidence.releases.find((r) => r.githubReleaseId === 102);
    const rel101 = result.evidence.releases.find((r) => r.githubReleaseId === 101);

    expect(rel103).toMatchObject({
      intervalHoursFromPrevious: 72,
      isRapidFollowUp: false,
    });
    expect(rel102).toMatchObject({
      intervalHoursFromPrevious: 6.5,
      isRapidFollowUp: true,
    });
    expect(rel101).toMatchObject({
      intervalHoursFromPrevious: null,
      isRapidFollowUp: false,
    });
  });

  it('computes prior-window momentum deltas (improved, regressed, insufficient, and null for all-time)', () => {
    // Current 30d window: 8 PRs with fast 6h cycle time (improved cycle time AND improved throughput)
    const currentPrs = Array.from({ length: 8 }, (_, idx) =>
      makeMergedPr(idx + 1, 6, idx + 1),
    );
    // Prior 30d window (31..60 days ago): 5 PRs with slower 12h cycle time
    const priorPrs = Array.from({ length: 5 }, (_, idx) =>
      makeMergedPr(idx + 101, 12, 35 + idx),
    );

    // Current 30d releases: 2 releases separated by 10 days (regressed vs prior 4-day interval)
    const releases: ReleaseInput[] = [
      {
        githubReleaseId: 1,
        tagName: 'v1.0.0',
        htmlUrl: 'https://example.com/r1',
        draft: false,
        prerelease: false,
        createdAtGh: new Date(REFERENCE_DATE.getTime() - 50 * 86_400_000),
        publishedAtGh: new Date(REFERENCE_DATE.getTime() - 50 * 86_400_000),
      },
      {
        githubReleaseId: 2,
        tagName: 'v1.1.0',
        htmlUrl: 'https://example.com/r2',
        draft: false,
        prerelease: false,
        createdAtGh: new Date(REFERENCE_DATE.getTime() - 46 * 86_400_000),
        publishedAtGh: new Date(REFERENCE_DATE.getTime() - 46 * 86_400_000), // 4d interval in prior 30d
      },
      {
        githubReleaseId: 3,
        tagName: 'v1.2.0',
        htmlUrl: 'https://example.com/r3',
        draft: false,
        prerelease: false,
        createdAtGh: new Date(REFERENCE_DATE.getTime() - 20 * 86_400_000),
        publishedAtGh: new Date(REFERENCE_DATE.getTime() - 20 * 86_400_000),
      },
      {
        githubReleaseId: 4,
        tagName: 'v1.3.0',
        htmlUrl: 'https://example.com/r4',
        draft: false,
        prerelease: false,
        createdAtGh: new Date(REFERENCE_DATE.getTime() - 10 * 86_400_000),
        publishedAtGh: new Date(REFERENCE_DATE.getTime() - 10 * 86_400_000), // 10d interval in current 30d
      },
    ];

    const res30 = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: [...currentPrs, ...priorPrs],
      enrichments: [],
      releases,
      annotations: [],
      objectives: [],
      filters: { ...DEFAULT_FILTERS, windowDays: 30 },
      referenceDate: REFERENCE_DATE,
    });

    expect(res30.distributions.momentum?.cycleTime).toMatchObject({
      previousValue: 12,
      absoluteDelta: -6,
      percentDelta: -50,
      previousSampleSize: 5,
      windowLabel: 'vs prior 30d',
      direction: 'improved',
    });
    expect(res30.distributions.momentum?.throughput).toMatchObject({
      previousSampleSize: 5,
      windowLabel: 'vs prior 30d',
      direction: 'improved',
    });
    expect(res30.distributions.momentum?.releaseInterval).toMatchObject({
      previousValue: 4,
      absoluteDelta: 6,
      percentDelta: 150,
      previousSampleSize: 1,
      windowLabel: 'vs prior 30d',
      direction: 'regressed',
    });

    // Insufficient prior sample (<5 PRs and 0 prior release intervals)
    const resInsufficient = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: [...currentPrs, ...priorPrs.slice(0, 3)],
      enrichments: [],
      releases: releases.slice(1), // only 1 release in prior window -> 0 prior intervals
      annotations: [],
      objectives: [],
      filters: { ...DEFAULT_FILTERS, windowDays: 30 },
      referenceDate: REFERENCE_DATE,
    });
    expect(resInsufficient.distributions.momentum?.cycleTime?.direction).toBe('insufficient');
    expect(resInsufficient.distributions.momentum?.throughput?.direction).toBe('insufficient');
    expect(resInsufficient.distributions.momentum?.releaseInterval?.direction).toBe('insufficient');

    // windowDays === 'all' returns null momentum entries
    const resAll = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: [...currentPrs, ...priorPrs],
      enrichments: [],
      releases,
      annotations: [],
      objectives: [],
      filters: { ...DEFAULT_FILTERS, windowDays: 'all' },
      referenceDate: REFERENCE_DATE,
    });
    expect(resAll.distributions.momentum).toEqual({
      cycleTime: null,
      throughput: null,
      releaseInterval: null,
    });
  });

  it('computes strict >50% integer busFactor for window non-bot PRs and all-time sampled commits', () => {
    // 10 non-bot PRs: alice=5 (exact 50%, not >50%), bob=3, carol=2 + 2 bot PRs
    // Top 1 = 5 <= 5, Top 2 = 8 > 5 -> windowPrBusFactor = 2
    const prs: PullRequestInput[] = [
      ...Array.from({ length: 5 }, (_, i) => makeMergedPr(i + 1, 4, i + 1, { authorLogin: 'alice' })),
      ...Array.from({ length: 3 }, (_, i) => makeMergedPr(i + 10, 4, i + 1, { authorLogin: 'bob' })),
      ...Array.from({ length: 2 }, (_, i) => makeMergedPr(i + 20, 4, i + 1, { authorLogin: 'carol' })),
      makeMergedPr(30, 1, 1, { authorLogin: 'dependabot[bot]', authorType: 'Bot' }),
      makeMergedPr(31, 1, 2, { authorLogin: 'renovate[bot]', authorType: 'Bot' }),
    ];

    const result = AnalyticsCalculatorService.calculate({
      repository: makeRepo(),
      pullRequests: prs,
      enrichments: [],
      releases: [],
      annotations: [],
      objectives: [],
      extendedIntel: {
        openPrs: null,
        verification: null,
        contributorsAndIssues: {
          fetchedAt: REFERENCE_DATE.toISOString(),
          status: 'ok',
          errorNote: null,
          // Total commits = 100: c1=30, c2=20 (cum 50, not >50), c3=20 (cum 70 > 50) -> k = 3
          contributors: [
            { login: 'c1', avatarUrl: null, htmlUrl: '', contributions: 30, sharePct: 30, type: 'User' },
            { login: 'c2', avatarUrl: null, htmlUrl: '', contributions: 20, sharePct: 20, type: 'User' },
            { login: 'c3', avatarUrl: null, htmlUrl: '', contributions: 20, sharePct: 20, type: 'User' },
            { login: 'c4', avatarUrl: null, htmlUrl: '', contributions: 15, sharePct: 15, type: 'User' },
            { login: 'c5', avatarUrl: null, htmlUrl: '', contributions: 15, sharePct: 15, type: 'User' },
          ],
          top1SharePct: 30,
          top3SharePct: 70,
          sampledContributorsCount: 5,
          participation: {
            status: 'unavailable',
            all52w: [],
            owner52w: [],
            community52w: [],
            ownerTotal: 0,
            communityTotal: 0,
            ownerSharePct: null,
          },
          issues: {
            openSampledCount: 0,
            closedRecentCount: 0,
            bugOpenCount: 0,
            bugPct: null,
            medianCloseHours: null,
            untriagedOldest: [],
          },
        },
      },
      filters: { ...DEFAULT_FILTERS, excludeBots: false },
      referenceDate: REFERENCE_DATE,
    });

    expect(result.distributions.busFactor).toEqual({
      windowPrBusFactor: 2,
      windowActiveAuthorCount: 3,
      allTimeCommitBusFactor: 3,
      top1AuthorLogin: 'alice',
      top1AuthorSharePct: 50,
    });
  });
});
