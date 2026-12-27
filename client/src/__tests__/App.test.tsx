import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import type {
  ProvenancedMetric,
  RepositoryAnalyticsResult,
  RepositoryListItem,
} from '../types/api.ts';

function makeMetric<T extends number | null>(
  key: string,
  label: string,
  area: ProvenancedMetric<T>['analyticalArea'],
  provenance: ProvenancedMetric<T>['provenance'],
  value: T,
  displayValue: string,
  status: ProvenancedMetric<T>['status'] = 'ok',
  evidenceType: 'pull_requests' | 'releases' | 'none' = 'pull_requests',
  evidenceIds: number[] = [101],
  statusReason?: string,
): ProvenancedMetric<T> {
  return {
    key,
    label,
    analyticalArea: area,
    value,
    displayValue,
    unit: 'units',
    sampleSize: status === 'unavailable' || status === 'no_data' ? 0 : evidenceIds.length,
    status,
    ...(statusReason ? { statusReason } : {}),
    provenance,
    dataSource: 'GitHub REST API',
    boundaryDefinition: `${label} boundary definition.`,
    evidenceType,
    evidenceIds,
  };
}

const MOCK_REPO: RepositoryListItem = {
  repository: {
    id: '507f1f77bcf86cd799439011',
    fullName: 'vitejs/vite',
    owner: 'vitejs',
    name: 'vite',
    htmlUrl: 'https://github.com/vitejs/vite',
    description: 'Next generation frontend tooling',
    defaultBranch: 'main',
    language: 'TypeScript',
    homepage: 'https://vite.dev',
    licenseName: 'MIT',
    topics: ['vite', 'build-tool'],
    starsCount: 72000,
    forksCount: 6500,
    openIssuesCount: 412,
    sizeKb: 18400,
    isArchived: false,
    isFork: false,
    createdAtGh: '2020-04-21T00:00:00Z',
    pushedAtGh: '2026-12-26T10:00:00Z',
    languages: [
      { name: 'TypeScript', bytes: 91000, pct: 91 },
      { name: 'JavaScript', bytes: 6000, pct: 6 },
      { name: 'CSS', bytes: 3000, pct: 3 },
    ],
    profileType: 'ecosystem',
    profileLabel: 'Established Ecosystem',
    profileContext: 'Mature frontend tooling project.',
    coreQuestion: 'What does steady delivery look like at scale?',
    syncStatus: 'synced',
    enrichmentStatus: 'complete',
    enrichmentNote: null,
    isPreseeded: true,
    lastSyncedAt: '2026-12-26T12:00:00Z',
    snapshotCapturedAt: '2026-12-26T12:00:00Z',
    lastSyncError: null,
    rateLimit: null,
  },
  summary: {
    windowAnchoredAt: '2026-12-26T12:00:00Z',
    availableTagStreams: ['core', 'plugin-legacy'],
    counts: {
      totalPullRequestsStored: 20,
      mergedPullRequestsInWindow: 15,
      closedUnmergedInWindow: 2,
      excludedBotPullRequests: 1,
      enrichedPullRequestsInWindow: 15,
      totalReleasesStored: 10,
      filteredReleasesInWindow: 8,
    },
    metrics: {
      medianPrCycleTimeHours: makeMetric<number | null>(
        'median_pr_cycle_time_hours',
        'Median PR Cycle Time',
        'Delivery Velocity',
        'Observed',
        6.5,
        '6.5 hrs',
        'ok',
        'pull_requests',
        [101, 102, 103],
      ),
      p90PrCycleTimeHours: makeMetric<number | null>(
        'p90_pr_cycle_time_hours',
        'p90 PR Cycle Time',
        'Delivery Velocity',
        'Observed',
        18.2,
        '18.2 hrs',
      ),
      mergedPrThroughputPerWeek: makeMetric<number | null>(
        'merged_pr_throughput_per_week',
        'Merged PR Throughput',
        'Delivery Velocity',
        'Observed',
        12.4,
        '12.4 PRs/wk',
      ),
      prRejectionRatePct: makeMetric<number | null>(
        'pr_rejection_rate_pct',
        'PR Rejection Rate',
        'Delivery Velocity',
        'Observed',
        11.8,
        '11.8%',
      ),
      releaseIntervalDays: makeMetric<number | null>(
        'release_interval_days',
        'Median Release Interval',
        'Delivery Velocity',
        'Observed',
        3.2,
        '3.2 days',
        'ok',
        'releases',
        [9001],
      ),
      rapidFollowUpReleases: makeMetric<number | null>(
        'rapid_follow_up_releases',
        'Rapid Follow-Up Releases',
        'Corrective Activity',
        'Heuristic / Annotated',
        1,
        '1 release',
        'ok',
        'releases',
        [9001],
      ),
      medianPrSizeLines: makeMetric<number | null>(
        'median_pr_size_lines',
        'Median Sampled PR Size',
        'Change Characteristics',
        'Observed (Sampled)',
        48,
        '48 lines',
      ),
      medianAdditions: makeMetric<number | null>(
        'median_additions',
        'Median Line Additions',
        'Change Characteristics',
        'Observed (Sampled)',
        32,
        '+32',
      ),
      medianDeletions: makeMetric<number | null>(
        'median_deletions',
        'Median Line Deletions',
        'Change Characteristics',
        'Observed (Sampled)',
        16,
        '-16',
      ),
      medianChangedFiles: makeMetric<number | null>(
        'median_changed_files',
        'Median Changed Files',
        'Change Characteristics',
        'Observed (Sampled)',
        3,
        '3 files',
      ),
      revertHeuristicPrs: makeMetric<number | null>(
        'revert_heuristic_prs',
        'Revert-Pattern PRs',
        'Corrective Activity',
        'Heuristic / Annotated',
        0,
        '0 (0%)',
      ),
      correctiveAnnotatedReleases: makeMetric<number | null>(
        'corrective_annotated_releases',
        'Corrective Releases (Annotated)',
        'Corrective Activity',
        'Heuristic / Annotated',
        0,
        '0 releases',
        'ok',
        'releases',
        [9001],
      ),
      ciPassRatePct: makeMetric<number | null>(
        'ci_pass_rate_pct',
        'Sampled CI Check Pass Rate',
        'Verification Evidence',
        'Observed / Annotated',
        93.3,
        '93.3%',
      ),
      selfMergedPrRatePct: makeMetric<number | null>(
        'self_merged_pr_rate_pct',
        'Sampled Self-Merged PR Rate',
        'Verification Evidence',
        'Observed (Sampled)',
        60,
        '60%',
      ),
      uncommentedMergeRatePct: makeMetric<number | null>(
        'uncommented_merge_rate_pct',
        'Zero-Comment Sampled Merges',
        'Verification Evidence',
        'Observed (Sampled)',
        40,
        '40%',
      ),
      releaseDocumentationRatePct: makeMetric<number | null>(
        'release_documentation_rate_pct',
        'Documented / Annotated Releases',
        'Verification Evidence',
        'Observed / Annotated',
        100,
        '100%',
        'ok',
        'releases',
        [9001],
      ),
      topContributorSharePct: makeMetric<number | null>(
        'top_contributor_share_pct',
        'Top-1 Contributor Share',
        'Change Characteristics',
        'Observed',
        34.5,
        '34.5%',
      ),
      deploymentReworkRate: makeMetric<null>(
        'deployment_rework_rate',
        'Deployment Rework Rate',
        'Production Stability',
        'Requires Deployment Telemetry',
        null,
        'Unavailable',
        'unavailable',
        'none',
        [],
      ),
      failedDeploymentRecoveryTime: makeMetric<null>(
        'failed_deployment_recovery_time',
        'Failed Deployment Recovery Time',
        'Production Stability',
        'Requires Deployment Telemetry',
        null,
        'Unavailable',
        'unavailable',
        'none',
        [],
      ),
    },
    objectives: [
      {
        id: 'obj-1',
        metricKey: 'median_pr_cycle_time_hours',
        label: 'Fast review',
        targetValue: 48,
        comparator: 'lte',
        unit: 'hours',
        actualValue: 6.5,
        status: 'pass',
        delta: -41.5,
        sampleSize: 15,
        notes: null,
      },
    ],
    distributions: {
      prSizeBuckets: [
        { bucket: 'XS', label: 'Extra Small', range: '0 to 10 lines', count: 0, prNumbers: [] },
        { bucket: 'S', label: 'Small', range: '11 to 50 lines', count: 1, prNumbers: [101] },
        { bucket: 'M', label: 'Medium', range: '51 to 250 lines', count: 0, prNumbers: [] },
        { bucket: 'L', label: 'Large', range: '251 to 1,000 lines', count: 0, prNumbers: [] },
        { bucket: 'XL', label: 'Extra Large', range: '>1,000 lines', count: 0, prNumbers: [] },
      ],
      velocityTimeline: [
        { weekStart: '2026-12-21', mergedCount: 5, medianCycleTimeHours: 6.5, prNumbers: [101] },
      ],
      tagStreams: [
        {
          stream: 'core',
          releaseCount: 4,
          intervalCount: 3,
          medianIntervalDays: 3.2,
          latestTag: 'v8.4.6',
          latestPublishedAt: '2026-12-24T05:12:18Z',
        },
      ],
      ciStatusCounts: { pass: 14, fail: 1, pending: 0, neutral: 0, none: 0 },
      releaseAnnotationCounts: {
        Normal: 0,
        Hotfix: 0,
        Rollback: 0,
        Investigation: 0,
        Unannotated: 1,
      },
      activePrAuthors: [{ login: 'alice', prCount: 15, sharePct: 100, isBot: false }],
      botPrSharePct: 6.2,
      latestReleaseSummary: {
        tagName: 'v8.4.6',
        tagStream: 'core',
        publishedAtGh: '2026-12-24T05:12:18Z',
        daysSinceRelease: 2,
      },
      momentum: {
        cycleTime: {
          previousValue: 8.0,
          absoluteDelta: -1.5,
          percentDelta: -18.8,
          previousSampleSize: 12,
          windowLabel: 'vs prior 90d',
          direction: 'improved',
        },
        throughput: {
          previousValue: 14.2,
          absoluteDelta: -1.8,
          percentDelta: -12.5,
          previousSampleSize: 12,
          windowLabel: 'vs prior 90d',
          direction: 'regressed',
        },
        releaseInterval: {
          previousValue: 4.0,
          absoluteDelta: -0.8,
          percentDelta: -20,
          previousSampleSize: 4,
          windowLabel: 'vs prior 90d',
          direction: 'improved',
        },
      },
      busFactor: {
        windowPrBusFactor: 1,
        windowActiveAuthorCount: 1,
        allTimeCommitBusFactor: 2,
        top1AuthorLogin: 'alice',
        top1AuthorSharePct: 100,
      },
    },
  },
};

const MOCK_ANALYTICS: RepositoryAnalyticsResult = {
  ...MOCK_REPO.summary,
  repository: MOCK_REPO.repository,
  filters: {
    windowDays: 90,
    excludeBots: true,
    tagStream: 'all',
    includePrereleases: false,
  },
  evidence: {
    pullRequests: [
      {
        number: 101,
        title: 'fix(core): tighten dependency scanner',
        authorLogin: 'alice',
        authorType: 'User',
        isBot: false,
        htmlUrl: 'https://github.com/vitejs/vite/pull/101',
        createdAtGh: '2026-12-24T00:00:00Z',
        mergedAtGh: '2026-12-24T06:30:00Z',
        cycleTimeHours: 6.5,
        isRevertHeuristic: false,
        linkedPrNumbers: [],
        labels: ['bug'],
        enrichment: {
          additions: 32,
          deletions: 16,
          totalLines: 48,
          changedFiles: 3,
          mergedByLogin: 'alice',
          isSelfMerged: true,
          commentsCount: 1,
          reviewCommentsCount: 2,
          ciStatus: 'pass',
          ciTotalCount: 2,
          ciPassedCount: 2,
          ciFailedCount: 0,
          ciPendingCount: 0,
          checkRuns: [{ name: 'test', status: 'completed', conclusion: 'success', htmlUrl: null }],
        },
      },
      {
        number: 102,
        title: 'chore(ci): clean stale cache keys',
        authorLogin: 'bob',
        authorType: 'User',
        isBot: false,
        htmlUrl: 'https://github.com/vitejs/vite/pull/102',
        createdAtGh: '2026-12-23T00:00:00Z',
        mergedAtGh: '2026-12-23T04:00:00Z',
        cycleTimeHours: 4.0,
        isRevertHeuristic: false,
        linkedPrNumbers: [],
        labels: ['chore'],
        enrichment: {
          additions: 12,
          deletions: 4,
          totalLines: 16,
          changedFiles: 1,
          mergedByLogin: 'alice',
          isSelfMerged: false,
          commentsCount: 0,
          reviewCommentsCount: 0,
          ciStatus: 'pass',
          ciTotalCount: 1,
          ciPassedCount: 1,
          ciFailedCount: 0,
          ciPendingCount: 0,
          checkRuns: [],
        },
      },
      {
        number: 103,
        title: 'docs: update migration guide',
        authorLogin: 'carol',
        authorType: 'User',
        isBot: false,
        htmlUrl: 'https://github.com/vitejs/vite/pull/103',
        createdAtGh: '2026-12-22T00:00:00Z',
        mergedAtGh: '2026-12-22T02:00:00Z',
        cycleTimeHours: 2.0,
        isRevertHeuristic: false,
        linkedPrNumbers: [],
        labels: ['docs'],
        enrichment: {
          additions: 8,
          deletions: 2,
          totalLines: 10,
          changedFiles: 1,
          mergedByLogin: null,
          isSelfMerged: null,
          commentsCount: null,
          reviewCommentsCount: null,
          ciStatus: 'pass',
          ciTotalCount: 1,
          ciPassedCount: 1,
          ciFailedCount: 0,
          ciPendingCount: 0,
          checkRuns: [],
        },
      },
    ],
    releases: [
      {
        githubReleaseId: 9001,
        tagName: 'v8.4.6',
        tagStream: 'core',
        name: 'v8.4.6',
        bodyPreview: 'Patch release',
        hasReleaseNotes: true,
        htmlUrl: 'https://github.com/vitejs/vite/releases/tag/v8.4.6',
        prerelease: false,
        publishedAtGh: '2026-12-24T05:12:18Z',
        intervalDaysFromPrevious: 0.5,
        intervalHoursFromPrevious: 12,
        isRapidFollowUp: true,
        annotation: null,
      },
    ],
  },
  measurementDistinctions: [
    'GitHub release frequency is not production deployment frequency.',
    'PR cycle time is not end-to-end production change lead time.',
    'A reverted PR or commit is not proof of a failed production deployment.',
    'A manual hotfix annotation is not confirmed production deployment rework.',
    'Passing CI checks do not establish production reliability.',
  ],
  extendedIntel: {
    openPrs: {
      fetchedAt: '2026-12-26T12:00:00Z',
      status: 'ok',
      errorNote: null,
      totalOpenSampled: 2,
      draftCount: 1,
      readyCount: 1,
      medianAgeDays: 18,
      staleCount: 1,
      items: [
        {
          number: 202,
          title: 'feat: improve HMR invalidation',
          authorLogin: 'bob',
          isBot: false,
          draft: true,
          createdAtGh: '2026-12-01T00:00:00Z',
          updatedAtGh: '2026-12-02T00:00:00Z',
          ageDays: 25,
          labels: ['enhancement'],
          htmlUrl: 'https://github.com/vitejs/vite/pull/202',
        },
      ],
    },
    verification: {
      fetchedAt: '2026-12-26T12:00:00Z',
      status: 'ok',
      errorNote: null,
      workflows: [
        {
          id: 1,
          name: 'CI',
          state: 'active',
          path: '.github/workflows/ci.yml',
          htmlUrl: 'https://github.com/vitejs/vite/actions/workflows/ci.yml',
        },
      ],
      workflowRuns: {
        totalChecked: 10,
        passRatePct: 90,
        medianDurationSec: 185,
        recentRuns: [
          {
            id: 50,
            name: 'CI',
            status: 'completed',
            conclusion: 'success',
            durationSec: 180,
            createdAtGh: '2026-12-26T09:00:00Z',
            htmlUrl: 'https://github.com/vitejs/vite/actions/runs/50',
          },
        ],
      },
      communityProfile: {
        status: 'available',
        healthPercentage: 100,
        files: {
          readme: true,
          license: true,
          contributing: true,
          codeOfConduct: true,
          security: true,
          issueTemplate: true,
          prTemplate: true,
        },
      },
      codeowners: { present: true, path: '.github/CODEOWNERS' },
      branchProtection: {
        status: 'exposed',
        defaultBranchProtected: true,
        note: 'Default branch protected.',
      },
    },
    contributorsAndIssues: {
      fetchedAt: '2026-12-26T12:00:00Z',
      status: 'ok',
      errorNote: null,
      contributors: [
        {
          login: 'yyx990803',
          avatarUrl: null,
          htmlUrl: 'https://github.com/yyx990803',
          contributions: 1200,
          sharePct: 34.5,
          type: 'User',
        },
      ],
      top1SharePct: 34.5,
      top3SharePct: 68.2,
      sampledContributorsCount: 30,
      participation: {
        status: 'available',
        all52w: Array.from({ length: 52 }, () => 12),
        owner52w: Array.from({ length: 52 }, () => 4),
        community52w: Array.from({ length: 52 }, () => 8),
        ownerTotal: 208,
        communityTotal: 416,
        ownerSharePct: 33.3,
      },
      issues: {
        openSampledCount: 12,
        closedRecentCount: 28,
        bugOpenCount: 4,
        bugPct: 33.3,
        medianCloseHours: 16.5,
        untriagedOldest: [
          {
            number: 999,
            title: 'Edge case with alias resolution',
            authorLogin: 'carol',
            createdAtGh: '2026-11-15T00:00:00Z',
            ageDays: 41,
            labels: [],
            commentsCount: 2,
            htmlUrl: 'https://github.com/vitejs/vite/issues/999',
          },
        ],
      },
    },
  },
  syncSnapshots: [
    {
      id: 'snap-1',
      capturedAt: '2026-12-26T12:00:00Z',
      syncStatus: 'synced',
      enrichmentStatus: 'complete',
      mergedPrsCount: 15,
      medianCycleTimeHours: 6.5,
      p90CycleTimeHours: 18.2,
      medianPrSizeLines: 48,
      ciPassRatePct: 93.3,
      releaseIntervalDays: 3.2,
      topContributorSharePct: 34.5,
      note: 'Preseeded baseline snapshot',
    },
  ],
};

function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
const originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (originalCreateObjectUrl) {
    Object.defineProperty(URL, 'createObjectURL', originalCreateObjectUrl);
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL');
  }
  if (originalRevokeObjectUrl) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectUrl);
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
  window.history.replaceState(null, '', '/');
});

describe('ShipTrace React Workspace', () => {
  it(
    'renders comparison matrix, workspace tabs, momentum chips, scatter/shockwave drilldowns, drawer filters, and JSON export',
    async () => {
      const capturedBlobs: Blob[] = [];
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn((blob: Blob) => {
          capturedBlobs.push(blob);
          return 'blob:mock-dossier';
        }),
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        if (url.includes('/rate-limit')) {
          return new Response(
            JSON.stringify({
              ok: true,
              data: {
                rateLimit: {
                  limit: 60,
                  remaining: 55,
                  used: 5,
                  resetAt: '2026-12-26T14:00:00Z',
                  resource: 'core',
                  lastCheckedAt: '2026-12-26T13:00:00Z',
                },
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/annotation') && init?.method === 'PUT') {
          return new Response(
            JSON.stringify({
              ok: true,
              data: {
                annotation: { id: 'ann-1', classification: 'Hotfix', note: 'Patched regression' },
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/analytics')) {
          return new Response(JSON.stringify({ ok: true, data: MOCK_ANALYTICS }), { status: 200 });
        }
        if (url.includes('/repositories')) {
          return new Response(
            JSON.stringify({ ok: true, data: { repositories: [MOCK_REPO] } }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }),
          { status: 404 },
        );
      });

      render(<App queryClient={createTestQueryClient()} />);

      expect((await screen.findAllByText('vitejs/vite')).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Established Ecosystem').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Profile Comparison').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Explicitly Unavailable/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Requires Deployment Telemetry')).toBeInTheDocument();
      expect(screen.getByText('Side-by-Side Delivery Comparison Matrix')).toBeInTheDocument();
      expect(screen.getByText(/Pass: Fast review/)).toBeInTheDocument();
      expect(screen.getByText(/1\/1 pass/)).toBeInTheDocument();
      expect(screen.getByText('Import from GitHub')).toBeInTheDocument();

      const matrixTable = screen.getByRole('region', { name: 'Cross-profile comparison table' });
      expect(within(matrixTable).getByRole('button', { name: /Sort by Bus Factor/i })).toBeInTheDocument();
      expect(within(matrixTable).getByText('1 author')).toBeInTheDocument();
      expect(within(matrixTable).getByText('@alice (100%)')).toBeInTheDocument();
      expect(within(matrixTable).getByText('-18.8%')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'facebook/react' }));
      expect(screen.getByDisplayValue('facebook/react')).toBeInTheDocument();

      const sortByCycleBtn = screen.getByRole('button', { name: /Sort by Cycle Time/i });
      fireEvent.click(sortByCycleBtn);
      expect(sortByCycleBtn.closest('th')).toHaveAttribute('aria-sort', 'ascending');

      fireEvent.click(screen.getByRole('button', { name: /Open Workspace/i }));

      expect(await screen.findByLabelText('Repository ticker header')).toBeInTheDocument();
      expect(screen.getByText('MIT')).toBeInTheDocument();
      expect(screen.getByText('72.0k')).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Overview' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Code Flow & PRs' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Releases & Shipping' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Verification, CI & Hygiene' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Contributors & Issues' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Team Governance & History' })).toBeInTheDocument();

      expect(screen.getByText('PR Velocity & Weekly Merge Pulse')).toBeInTheDocument();
      const improvedChipText = screen.getByText('-18.8% vs prior 90d');
      expect(improvedChipText).toBeInTheDocument();
      expect(improvedChipText.parentElement).toHaveClass('sp-tone-emerald');

      const regressedChipText = screen.getByText('-12.5% vs prior 90d');
      expect(regressedChipText).toBeInTheDocument();
      expect(regressedChipText.parentElement).toHaveClass('sp-tone-rose');
      expect(within(regressedChipText.parentElement!).getByText('Regressed:')).toBeInTheDocument();

      expect(screen.getByRole('button', { name: /Bus Factor: 1/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /60% Self-Merged/i })).toBeInTheDocument();
      expect(screen.getByText('Bus Factor Alert')).toBeInTheDocument();
      expect(screen.getByText('34.5%')).toBeInTheDocument();
      expect(screen.getByText('Active Flags')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Size × Cycle' }));
      expect(screen.getByText('Change Physics: PR Size × Cycle Time')).toBeInTheDocument();
      const scatterPrButton = screen.getByRole('button', { name: /PR #101:/i });
      expect(scatterPrButton).toBeInTheDocument();
      fireEvent.click(scatterPrButton);

      await waitFor(() => {
        expect(screen.getByText('Evidence Drilldown')).toBeInTheDocument();
        expect(screen.getByText('PR #101: fix(core): tighten dependency scanner')).toBeInTheDocument();
        expect(screen.getByText('Merged by @alice')).toBeInTheDocument();
        expect(screen.getByText('Self-merged')).toBeInTheDocument();
        expect(screen.getByText('3 comments')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: 'Close evidence drawer' }));

      fireEvent.click(screen.getByRole('button', { name: 'Commit Cadence' }));
      expect(screen.getByText('52-Week Commit Cadence (Owner vs. Community)')).toBeInTheDocument();

      const snapshotAside = screen.getByLabelText('Health and risk snapshot');
      fireEvent.click(within(snapshotAside).getByRole('button', { name: 'Add' }));
      const addObjectiveDialog = screen.getByRole('dialog');
      expect(addObjectiveDialog).toHaveAttribute('open');
      expect(screen.getByLabelText('Metric')).toHaveValue('release_interval_days');
      fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));
      expect(addObjectiveDialog).not.toHaveAttribute('open');

      fireEvent.click(screen.getByRole('button', { name: 'View 5 measurement boundaries' }));
      const boundariesDialog = screen.getByRole('dialog');
      expect(boundariesDialog).toHaveAttribute('open');
      expect(screen.getByText('5 Measurement Boundaries')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Close boundaries modal' }));
      expect(boundariesDialog).not.toHaveAttribute('open');

      fireEvent.click(screen.getByRole('button', { name: '30d' }));
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining('windowDays=30'),
          expect.anything(),
        );
        expect(window.location.search).toContain('window=30');
      });

      const traceButtons = await screen.findAllByRole('button', { name: 'Trace' });
      fireEvent.click(traceButtons[0]!);

      await waitFor(() => {
        expect(screen.getByText('Evidence Drilldown')).toBeInTheDocument();
        expect(screen.getByText('3/3 shown')).toBeInTheDocument();
        expect(screen.getByText(/fix\(core\): tighten dependency scanner/)).toBeInTheDocument();
        expect(screen.getByText(/chore\(ci\): clean stale cache keys/)).toBeInTheDocument();
        expect(screen.getByText(/docs: update migration guide/)).toBeInTheDocument();
        expect(screen.getByText('Not captured, re-sync')).toBeInTheDocument();
        expect(screen.getByLabelText('Sort')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Self-merged only' }));
      expect(screen.getByText('1/3 shown')).toBeInTheDocument();
      expect(screen.getByText(/fix\(core\): tighten dependency scanner/)).toBeInTheDocument();
      expect(screen.queryByText(/chore\(ci\): clean stale cache keys/)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'No comments' }));
      expect(screen.getByText('1/3 shown')).toBeInTheDocument();
      expect(screen.getByText(/chore\(ci\): clean stale cache keys/)).toBeInTheDocument();
      expect(screen.queryByText(/fix\(core\): tighten dependency scanner/)).not.toBeInTheDocument();
      expect(screen.queryByText(/docs: update migration guide/)).not.toBeInTheDocument();

      fireEvent.click(
        within(screen.getByRole('group', { name: 'Filter pull requests' })).getByRole('button', {
          name: 'All',
        }),
      );
      expect(screen.getByText('3/3 shown')).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Filter evidence records'), {
        target: { value: 'nonexistent-query' },
      });
      expect(screen.getByText('0/3 shown')).toBeInTheDocument();
      expect(screen.getByText('No matching pull requests found for this filter.')).toBeInTheDocument();
      const evidenceDialog = screen.getByRole('dialog');
      fireEvent.click(screen.getByRole('button', { name: 'Close evidence drawer' }));
      expect(evidenceDialog).not.toHaveAttribute('open');
      expect(screen.queryByText('Evidence Drilldown')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: 'Code Flow & PRs' }));
      expect(screen.getByText('Open PR Queue Health')).toBeInTheDocument();
      expect(screen.getByText('18.2 hrs')).toBeInTheDocument();
      expect(screen.getByText('11.8%')).toBeInTheDocument();
      expect(screen.getAllByText(/feat: improve HMR invalidation/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Pull Request Ledger')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: 'Releases & Shipping' }));
      expect(screen.getByText('Release Cadence & Shockwave Timeline')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Timeline & Ledger' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const shockwaveNode = screen.getByRole('button', { name: /Release v8\.4\.6 \(core\)/i });
      expect(shockwaveNode).toBeInTheDocument();
      expect(screen.getByText('+12h')).toBeInTheDocument();
      expect(screen.getByText('Published Releases & Team Annotations')).toBeInTheDocument();

      fireEvent.click(shockwaveNode);
      await waitFor(() => {
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText('Evidence Drilldown')).toBeInTheDocument();
        expect(within(dialog).getByText('Release v8.4.6')).toBeInTheDocument();
        expect(within(dialog).getByText('Patch release')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: 'Close evidence drawer' }));

      const releaseFilterInput = screen.getByLabelText('Filter releases by tag or classification');
      fireEvent.change(releaseFilterInput, {
        target: { value: 'nonexistent-release-tag' },
      });
      expect(screen.queryByText('v8.4.6')).not.toBeInTheDocument();
      fireEvent.change(releaseFilterInput, { target: { value: '' } });

      fireEvent.click(screen.getByRole('button', { name: 'Annotate' }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('radio', { name: 'Hotfix' }));
      fireEvent.change(screen.getByLabelText('Root-Cause or Context Note'), {
        target: { value: 'Patched regression' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save Annotation' }));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining('/releases/9001/annotation'),
          expect.objectContaining({ method: 'PUT' }),
        );
      });

      fireEvent.click(screen.getByRole('tab', { name: 'Verification, CI & Hygiene' }));
      expect(screen.getByText('Sampled Self-Merged PR Rate')).toBeInTheDocument();
      expect(screen.getByText('Zero-Comment Sampled Merges')).toBeInTheDocument();
      expect(screen.getByText('60%')).toBeInTheDocument();
      expect(screen.getByText('40%')).toBeInTheDocument();
      expect(screen.getByText('Repository Hygiene Checklist')).toBeInTheDocument();
      expect(screen.getByText('100% health')).toBeInTheDocument();
      expect(screen.getByText('SECURITY.md')).toBeInTheDocument();
      expect(screen.getByText('Present (.github/CODEOWNERS)')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: 'Contributors & Issues' }));
      expect(screen.getByText('Bus Factor & Top Contributors')).toBeInTheDocument();
      expect(screen.getByText('Window PR Bus Factor (>50%)')).toBeInTheDocument();
      expect(screen.getByText('1 author')).toBeInTheDocument();
      expect(screen.getByText('Top author: @alice (100%)')).toBeInTheDocument();
      expect(screen.getByText('Commit Bus Factor (>50%)')).toBeInTheDocument();
      expect(screen.getByText('2 contributors')).toBeInTheDocument();
      expect(screen.getByText('yyx990803')).toBeInTheDocument();
      expect(screen.getByText('Issue Backlog Pressure')).toBeInTheDocument();
      expect(screen.getByText(/Edge case with alias resolution/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: 'Team Governance & History' }));
      expect(screen.getByText('Sync History & Drift Deltas')).toBeInTheDocument();
      expect(screen.getByText('Exportable Repository Dossier')).toBeInTheDocument();
      expect(screen.getByText(/## Momentum/)).toBeInTheDocument();
      expect(screen.getByText(/## Bus Factor/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Download .json' }));
      expect(capturedBlobs).toHaveLength(1);
      const blobText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read exported blob'));
        reader.readAsText(capturedBlobs[0]!);
      });
      const exportedPayload: unknown = JSON.parse(blobText);
      expect(exportedPayload).toMatchObject({
        distributions: {
          momentum: MOCK_ANALYTICS.distributions.momentum,
          busFactor: MOCK_ANALYTICS.distributions.busFactor,
        },
      });

      fireEvent.click(screen.getByRole('button', { name: /Delete objective Fast review/i }));
      expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument();
    },
    15_000,
  );

  it(
    'handles no_data review rigor, insufficient momentum, all-time null momentum, and unloaded commit bus factor',
    async () => {
      const noDataAnalytics: RepositoryAnalyticsResult = {
        ...MOCK_ANALYTICS,
        metrics: {
          ...MOCK_ANALYTICS.metrics,
          selfMergedPrRatePct: makeMetric<number | null>(
            'self_merged_pr_rate_pct',
            'Sampled Self-Merged PR Rate',
            'Verification Evidence',
            'Observed (Sampled)',
            null,
            'Sync to sample',
            'no_data',
            'none',
            [],
            'Re-sync repository to capture PR merger attribution.',
          ),
          uncommentedMergeRatePct: makeMetric<number | null>(
            'uncommented_merge_rate_pct',
            'Zero-Comment Sampled Merges',
            'Verification Evidence',
            'Observed (Sampled)',
            null,
            'Sync to sample',
            'no_data',
            'none',
            [],
            'Re-sync repository to capture PR comment counts.',
          ),
        },
        distributions: {
          ...MOCK_ANALYTICS.distributions,
          momentum: {
            cycleTime: {
              previousValue: null,
              absoluteDelta: null,
              percentDelta: null,
              previousSampleSize: 2,
              windowLabel: 'vs prior 90d',
              direction: 'insufficient',
            },
            throughput: {
              previousValue: null,
              absoluteDelta: null,
              percentDelta: null,
              previousSampleSize: 2,
              windowLabel: 'vs prior 90d',
              direction: 'insufficient',
            },
            releaseInterval: {
              previousValue: null,
              absoluteDelta: null,
              percentDelta: null,
              previousSampleSize: 0,
              windowLabel: 'vs prior 90d',
              direction: 'insufficient',
            },
          },
          busFactor: {
            windowPrBusFactor: 1,
            windowActiveAuthorCount: 1,
            allTimeCommitBusFactor: null,
            top1AuthorLogin: 'alice',
            top1AuthorSharePct: 100,
          },
        },
        evidence: {
          ...MOCK_ANALYTICS.evidence,
          pullRequests: [MOCK_ANALYTICS.evidence.pullRequests[2]!],
        },
        extendedIntel: {
          openPrs: null,
          verification: MOCK_ANALYTICS.extendedIntel!.verification,
          contributorsAndIssues: null,
        },
      };

      const allWindowAnalytics: RepositoryAnalyticsResult = {
        ...noDataAnalytics,
        filters: {
          ...noDataAnalytics.filters,
          windowDays: 'all',
        },
        distributions: {
          ...noDataAnalytics.distributions,
          momentum: {
            cycleTime: null,
            throughput: null,
            releaseInterval: null,
          },
        },
      };

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/rate-limit')) {
          return new Response(JSON.stringify({ ok: true, data: { rateLimit: null } }), {
            status: 200,
          });
        }
        if (url.includes('/analytics') && url.includes('windowDays=all')) {
          return new Response(JSON.stringify({ ok: true, data: allWindowAnalytics }), {
            status: 200,
          });
        }
        if (url.includes('/analytics')) {
          return new Response(JSON.stringify({ ok: true, data: noDataAnalytics }), {
            status: 200,
          });
        }
        if (url.includes('/repositories')) {
          return new Response(
            JSON.stringify({ ok: true, data: { repositories: [MOCK_REPO] } }),
            { status: 200 },
          );
        }
        if (url.includes('/intel')) {
          return new Response(
            JSON.stringify({
              ok: true,
              data: {
                repository: MOCK_REPO.repository,
                extendedIntel: noDataAnalytics.extendedIntel,
                rateLimit: null,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }),
          { status: 404 },
        );
      });

      window.history.replaceState(null, '', `/?repo=${MOCK_REPO.repository.id}`);
      render(<App queryClient={createTestQueryClient()} />);

      const kpiSection = await screen.findByLabelText('Primary repository KPIs');
      expect(within(kpiSection).getAllByText('Insufficient prior sample')).toHaveLength(3);
      expect(within(kpiSection).queryByText(/null|undefined|NaN/i)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'All' }));
      await waitFor(() => {
        expect(window.location.search).toContain('window=all');
        const liveKpiSection = screen.getByLabelText('Primary repository KPIs');
        expect(within(liveKpiSection).queryAllByText('Insufficient prior sample')).toHaveLength(0);
      });
      const liveKpiSection = screen.getByLabelText('Primary repository KPIs');
      expect(within(liveKpiSection).queryByText(/null|undefined|NaN/i)).not.toBeInTheDocument();

      const traceButtons = within(liveKpiSection).getAllByRole('button', { name: 'Trace' });
      fireEvent.click(traceButtons[0]!);
      await waitFor(() => {
        expect(screen.getByText('Not captured, re-sync')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Self-merged only' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'No comments' })).not.toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: 'Close evidence drawer' }));

      fireEvent.click(screen.getByRole('tab', { name: 'Verification, CI & Hygiene' }));
      const checkRunsSection = screen.getByLabelText('Sampled PR head-commit check runs');
      expect(
        within(checkRunsSection).getByText('Re-sync repository to capture PR merger attribution.'),
      ).toBeInTheDocument();
      expect(
        within(checkRunsSection).getByText('Re-sync repository to capture PR comment counts.'),
      ).toBeInTheDocument();
      expect(within(checkRunsSection).queryByText('Sync to sample')).not.toBeInTheDocument();
      expect(within(checkRunsSection).queryByRole('button', { name: 'Trace' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: 'Contributors & Issues' }));
      expect(screen.getByText('Load contributors intel')).toBeInTheDocument();
    },
    15_000,
  );
});
