import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  ArrowsDownUpIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  ClockIcon,
  CpuIcon,
  FunnelIcon,
  GitBranchIcon,
  GithubLogoIcon,
  GitPullRequestIcon,
  type Icon,
  MinusCircleIcon,
  PlusIcon,
  RobotIcon,
  ShieldCheckIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  SparkleIcon,
  StackIcon,
  TagIcon,
  TrashIcon,
  WarningIcon,
} from './icons.ts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiClientError, shipTraceApi, WINDOW_OPTIONS } from '../api/client.ts';
import { formatSyncFeedback } from '../lib/format.ts';
import { useModalDialog } from '../lib/webPlatform.ts';
import type {
  EvaluatedObjective,
  MomentumDelta,
  ProfileType,
  ProvenanceLabel,
  RepositoryListItem,
  WindowFilter,
} from '../types/api.ts';
import { MomentumBadge } from './MomentumBadge.tsx';
import { PROVENANCE_STYLES, ProvenanceBadge } from './ProvenanceBadge.tsx';

interface ComparisonViewProps {
  repositories: RepositoryListItem[];
  isLoading: boolean;
  isFetching: boolean;
  errorMessage: string | null;
  windowDays: WindowFilter;
  excludeBots: boolean;
  onChangeWindowDays: (next: WindowFilter) => void;
  onToggleExcludeBots: (next: boolean) => void;
  onSelectRepository: (repoId: string) => void;
}

type MatrixSortField =
  | 'default'
  | 'cycle'
  | 'throughput'
  | 'cadence'
  | 'size'
  | 'busFactor'
  | 'ci'
  | 'objectives';

const PROVENANCE_LEVELS: ReadonlyArray<{
  label: ProvenanceLabel;
  summary: string;
}> = [
  {
    label: 'Observed',
    summary: 'PR merge cycle times, throughput, and per-stream tag release intervals.',
  },
  {
    label: 'Observed (Sampled)',
    summary: 'Diff size and file counts capped at latest ≤15 merged PRs to protect REST quotas.',
  },
  {
    label: 'Heuristic / Annotated',
    summary: 'Deterministic revert-title heuristics and team-managed release annotations.',
  },
  {
    label: 'Observed / Annotated',
    summary: 'CI check-run status on sampled PR heads and documented release notes.',
  },
  {
    label: 'Requires Deployment Telemetry',
    summary:
      'Deployment Rework and Recovery remain Explicitly Unavailable without pipeline\u00A0telemetry.',
  },
];

const MEASUREMENT_DISTINCTIONS: Array<{ rule: string; icon: Icon }> = [
  {
    rule: 'GitHub release frequency is not production deployment frequency.',
    icon: TagIcon,
  },
  {
    rule: 'PR cycle time is not end-to-end production change lead time.',
    icon: ClockIcon,
  },
  {
    rule: 'A reverted PR or commit is not proof of a failed production deployment.',
    icon: ArrowCounterClockwiseIcon,
  },
  {
    rule: 'A manual hotfix annotation is not confirmed production deployment rework.',
    icon: WarningIcon,
  },
  {
    rule: 'Passing CI checks do not establish production reliability.',
    icon: ShieldCheckIcon,
  },
];

const PROFILE_ICON: Record<ProfileType, Icon> = {
  ecosystem: StackIcon,
  'ai-assisted': SparkleIcon,
  'hardware-sensitive': CpuIcon,
  custom: GitBranchIcon,
};

function ObjectiveSummaryRow({ obj }: { obj: EvaluatedObjective }) {
  const actualLabel =
    obj.actualValue !== null ? `${obj.actualValue} ${obj.unit}` : 'Unavailable';

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-xs">
      <div className="flex min-w-0 items-center gap-1.5">
        {obj.status === 'pass' ? (
          <CheckCircleIcon
            size={14}
            weight="fill"
            className="flex-none text-[var(--sp-emerald-fg)]"
            aria-hidden="true"
          />
        ) : obj.status === 'breach' ? (
          <WarningIcon
            size={14}
            weight="fill"
            className="flex-none text-[var(--sp-rose-fg)]"
            aria-hidden="true"
          />
        ) : (
          <MinusCircleIcon
            size={14}
            className="flex-none text-[var(--sp-text-muted)]"
            aria-hidden="true"
          />
        )}
        <span
          className={`font-semibold ${
            obj.status === 'pass'
              ? 'text-[var(--sp-emerald-fg)]'
              : obj.status === 'breach'
                ? 'text-[var(--sp-rose-fg)]'
                : 'text-[var(--sp-text-muted)]'
          }`}
        >
          {obj.status === 'pass'
            ? `Pass: ${obj.label}`
            : obj.status === 'breach'
              ? `Breach: ${obj.label}`
              : `Insufficient data: ${obj.label}`}
        </span>
      </div>

      <span className="font-mono text-xs font-semibold text-[var(--sp-text-silver)] tabular-nums">
        {actualLabel} ({obj.comparator === 'lte' ? '≤' : '≥'} {obj.targetValue})
      </span>
    </div>
  );
}

function getSortMetricValue(item: RepositoryListItem, field: MatrixSortField): number | null {
  const m = item.summary.metrics;
  switch (field) {
    case 'cycle':
      return m.medianPrCycleTimeHours.value;
    case 'throughput':
      return m.mergedPrThroughputPerWeek.value;
    case 'cadence':
      return m.releaseIntervalDays.value;
    case 'size':
      return m.medianPrSizeLines.value;
    case 'busFactor':
      return item.summary.distributions.busFactor.windowPrBusFactor;
    case 'ci':
      return m.ciPassRatePct.value;
    case 'objectives': {
      const total = item.summary.objectives.length;
      if (total === 0) return null;
      const passed = item.summary.objectives.filter((o) => o.status === 'pass').length;
      return passed / total;
    }
    default:
      return null;
  }
}

export function ComparisonView({
  repositories,
  isLoading,
  isFetching,
  errorMessage,
  windowDays,
  excludeBots,
  onChangeWindowDays,
  onToggleExcludeBots,
  onSelectRepository,
}: ComparisonViewProps) {
  const queryClient = useQueryClient();
  const [repoInput, setRepoInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [repoToDelete, setRepoToDelete] = useState<RepositoryListItem | null>(null);
  const [sortField, setSortField] = useState<MatrixSortField>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelDeleteButtonRef = useRef<HTMLButtonElement | null>(null);
  const deleteTitleId = useId();

  const totalMergedInWindow = repositories.reduce(
    (sum, item) => sum + item.summary.counts.mergedPullRequestsInWindow,
    0,
  );
  const allObjectives = repositories.flatMap((r) => r.summary.objectives);
  const totalPassingObjectives = allObjectives.filter((o) => o.status === 'pass').length;

  const matrixMaxima = {
    cycle: Math.max(
      1,
      ...repositories.map((r) => r.summary.metrics.medianPrCycleTimeHours.value ?? 0),
    ),
    throughput: Math.max(
      1,
      ...repositories.map((r) => r.summary.metrics.mergedPrThroughputPerWeek.value ?? 0),
    ),
    cadence: Math.max(
      1,
      ...repositories.map((r) => r.summary.metrics.releaseIntervalDays.value ?? 0),
    ),
    size: Math.max(
      1,
      ...repositories.map((r) => r.summary.metrics.medianPrSizeLines.value ?? 0),
    ),
  };

  const sortedRepositories = useMemo(() => {
    if (sortField === 'default') return repositories;
    return [...repositories].sort((a, b) => {
      const av = getSortMetricValue(a, sortField);
      const bv = getSortMetricValue(b, sortField);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortDir === 'asc' ? av - bv : bv - av;
    });
  }, [repositories, sortField, sortDir]);

  const handleSortToggle = (field: Exclude<MatrixSortField, 'default'>) => {
    if (sortField === field) {
      if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortField('default');
        setSortDir('asc');
      }
    } else {
      setSortField(field);
      setSortDir(field === 'throughput' || field === 'ci' || field === 'objectives' ? 'desc' : 'asc');
    }
  };

  useModalDialog(
    deleteDialogRef,
    cancelDeleteButtonRef,
    Boolean(repoToDelete),
    () => setRepoToDelete(null),
  );

  const registerMutation = useMutation({
    mutationFn: (slug: string) => shipTraceApi.registerRepository(slug),
    onSuccess: async (data) => {
      setRepoInput('');
      setFormError(null);
      setSyncNotice(`Registered ${data.repository.fullName} (${data.repository.syncStatus}).`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['rate-limit'] }),
      ]);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Failed to register and synchronize repository.';
      setFormError(msg);
    },
  });

  const syncMutation = useMutation({
    mutationFn: (repoId: string) => shipTraceApi.syncRepository(repoId),
    onSuccess: async (data) => {
      setSyncNotice(formatSyncFeedback(data.syncSummary, true));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['rate-limit'] }),
      ]);
    },
    onError: (err) => {
      setSyncNotice(err instanceof Error ? err.message : 'Synchronization failed.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (repoId: string) => shipTraceApi.deleteRepository(repoId),
    onSuccess: async () => {
      setRepoToDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['repositories'] });
    },
  });

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = repoInput.trim();
    if (trimmed.length < 3) {
      setFormError('Enter a repository like "owner/repo" or a full github.com URL.');
      return;
    }
    registerMutation.mutate(trimmed);
  };

  const windowLabel = windowDays === 'all' ? 'All history' : `${windowDays}-day window`;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[var(--sp-text)]">
            Engineering Profile Comparison
          </h1>
          <p className="mt-1.5 max-w-[64ch] text-sm leading-relaxed text-[var(--sp-text-muted)]">
            Measure what can be observed, separate heuristics from telemetry, and trace every
            delivery metric directly to backing pull requests and releases.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          aria-label="Register public GitHub repository"
          className="sp-card p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="add-repo-input"
              className="inline-flex items-center gap-2 text-xs font-bold text-[var(--sp-text)]"
            >
              <GithubLogoIcon size={16} weight="fill" aria-hidden="true" />
              <span>Import from GitHub</span>
            </label>
            <span className="font-mono text-xs text-[var(--sp-text-faint)]">Public REST API</span>
          </div>

          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <input
              id="add-repo-input"
              name="repository"
              type="text"
              required
              minLength={3}
              value={repoInput}
              onChange={(e) => {
                setRepoInput(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="owner/repo or GitHub URL"
              aria-describedby="add-repo-hint"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="sp-input flex-1 font-mono"
            />
            <button
              type="submit"
              disabled={registerMutation.isPending}
              className="sp-btn sp-btn-primary shrink-0 px-4"
            >
              <PlusIcon size={14} aria-hidden="true" />
              <span>{registerMutation.isPending ? 'Syncing…' : 'Register & Sync'}</span>
            </button>
          </div>
          <span id="add-repo-hint" className="sr-only">
            Enter a GitHub owner/repo slug or full repository URL
          </span>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--sp-text-muted)]">
            <span className="font-medium">Try:</span>
            {['facebook/react', 'vercel/next.js', 'expressjs/express'].map((slug) => {
              const selected = repoInput.trim() === slug;
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => {
                    setRepoInput(slug);
                    setFormError(null);
                  }}
                  className={`min-h-8 rounded-md border px-2.5 font-mono text-xs font-medium transition-colors ${
                    selected
                      ? 'border-[var(--sp-accent)] bg-[var(--sp-accent-soft)] text-[var(--sp-accent)]'
                      : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-silver)] hover:border-[var(--sp-border-control)] hover:bg-[var(--sp-surface)]'
                  }`}
                >
                  {slug}
                </button>
              );
            })}
          </div>

          {formError ? (
            <div
              role="alert"
              className="sp-tone-rose mt-2.5 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-semibold"
            >
              <WarningIcon size={14} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}
        </form>
      </section>

      {syncNotice ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-lg border border-[var(--sp-border-strong)] bg-[var(--sp-surface)] px-4 py-2.5 text-xs text-[var(--sp-text)]"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircleIcon
              size={15}
              weight="fill"
              className="flex-none text-[var(--sp-accent)]"
              aria-hidden="true"
            />
            <span>{syncNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="min-h-8 shrink-0 rounded-md px-2.5 text-xs font-semibold text-[var(--sp-text-muted)] hover:bg-[var(--sp-surface-muted)] hover:text-[var(--sp-text)]"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div
        role="search"
        aria-label="Comparison analytics filters"
        className="sp-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--sp-text)]">
            <FunnelIcon
              size={14}
              weight="fill"
              className="text-[var(--sp-accent)]"
              aria-hidden="true"
            />
            <span>Comparison Scope</span>
          </span>

          <div role="group" aria-label="Comparison time window" className="sp-segmented">
            {WINDOW_OPTIONS.map((opt) => {
              const active = windowDays === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeWindowDays(opt.value)}
                  className="sp-segmented-btn"
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <label
            htmlFor="comparison-exclude-bots"
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--sp-border-control)] bg-[var(--sp-surface)] px-3 text-xs font-medium text-[var(--sp-text-silver)] transition-colors hover:bg-[var(--sp-surface-muted)]"
          >
            <input
              id="comparison-exclude-bots"
              type="checkbox"
              checked={excludeBots}
              onChange={(e) => onToggleExcludeBots(e.target.checked)}
              className="h-4 w-4"
            />
            <RobotIcon
              size={14}
              className="text-[var(--sp-text-muted)]"
              aria-hidden="true"
            />
            <span>Exclude dependency bots</span>
          </label>
        </div>

        <span className="text-xs font-medium text-[var(--sp-text-muted)] tabular-nums">
          {isLoading
            ? 'Loading tracked profiles…'
            : isFetching
              ? 'Recalculating…'
              : `${windowLabel} · ${totalMergedInWindow} merged PRs · ${totalPassingObjectives}/${allObjectives.length} objectives passing`}
        </span>
      </div>

      <section aria-labelledby="profiles-heading">
        <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2
              id="profiles-heading"
              className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--sp-text)]"
            >
              Tracked Engineering Profiles{!isLoading ? ` (${repositories.length})` : ''}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
              Context, observed delivery baselines, and active objective status
            </p>
          </div>
        </div>

        {errorMessage ? (
          <div role="alert" className="sp-tone-rose rounded-xl border p-5 text-sm font-medium">
            Unable to load repositories: {errorMessage}
          </div>
        ) : isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface)]"
              />
            ))}
          </div>
        ) : repositories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface)] p-10 text-center">
            <p className="text-sm font-semibold text-[var(--sp-text)]">
              No repositories registered yet.
            </p>
            <p className="mt-1.5 text-xs text-[var(--sp-text-muted)]">
              Run the backend seed script or import a public GitHub repository above.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {repositories.map((item) => {
              const { repository: repo, summary } = item;
              const isSyncingThis =
                syncMutation.isPending && syncMutation.variables === repo.id;
              const ProfileIcon = PROFILE_ICON[repo.profileType] ?? GitBranchIcon;
              const isSynced = repo.syncStatus === 'synced';
              const isPartial =
                repo.syncStatus === 'partial' || repo.syncStatus === 'rate_limited';

              return (
                <article
                  key={repo.id}
                  className="sp-card sp-card-hover flex min-w-0 flex-col justify-between p-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[var(--sp-text-silver)]">
                        <ProfileIcon
                          size={15}
                          className="flex-none text-[var(--sp-accent)]"
                          aria-hidden="true"
                        />
                        <span className="truncate">{repo.profileLabel}</span>
                      </span>

                      <div className="flex shrink-0 items-center gap-2">
                        {repo.language ? (
                          <span className="font-mono text-xs font-medium text-[var(--sp-text-muted)]">
                            {repo.language}
                          </span>
                        ) : null}
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                            isSynced
                              ? 'sp-tone-emerald'
                              : isPartial
                                ? 'sp-tone-amber'
                                : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-muted)]'
                          }`}
                        >
                          {isSynced ? (
                            <CheckCircleIcon size={12} weight="fill" aria-hidden="true" />
                          ) : isPartial ? (
                            <WarningIcon size={12} weight="fill" aria-hidden="true" />
                          ) : (
                            <ClockIcon size={12} aria-hidden="true" />
                          )}
                          <span>{repo.isPreseeded ? 'Preseeded' : repo.syncStatus}</span>
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display min-w-0 text-base font-bold break-words text-[var(--sp-text)]">
                        {repo.fullName}
                      </h3>
                      <a
                        href={repo.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${repo.fullName} on GitHub`}
                        className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-[var(--sp-text-muted)] transition-colors hover:bg-[var(--sp-surface-muted)] hover:text-[var(--sp-text)]"
                      >
                        <span>GitHub</span>
                        <ArrowSquareOutIcon size={12} aria-hidden="true" />
                      </a>
                    </div>

                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--sp-text-muted)]">
                      {repo.profileContext}
                    </p>

                    <p className="mt-2.5 text-xs leading-relaxed font-medium text-[var(--sp-text-silver)] italic">
                      {repo.coreQuestion}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[var(--sp-text-muted)] tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <GitPullRequestIcon
                          size={14}
                          className="text-[var(--sp-accent)]"
                          aria-hidden="true"
                        />
                        <strong className="font-bold text-[var(--sp-text)]">
                          {summary.counts.mergedPullRequestsInWindow}
                        </strong>{' '}
                        merged
                      </span>
                      <span>
                        <strong className="font-bold text-[var(--sp-text)]">
                          {summary.counts.filteredReleasesInWindow}
                        </strong>{' '}
                        releases · {summary.availableTagStreams.length} stream
                        {summary.availableTagStreams.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <dl className="mt-3 grid grid-cols-2 border-y border-[var(--sp-border)] text-xs">
                      {[
                        {
                          label: 'PR Cycle Time',
                          labelContext: `${repo.fullName} PR Cycle Time`,
                          metric: summary.metrics.medianPrCycleTimeHours,
                          cellClass: 'border-r border-b border-[var(--sp-border)] py-2.5 pr-3',
                        },
                        {
                          label: 'Throughput',
                          labelContext: `${repo.fullName} Merged Throughput`,
                          metric: summary.metrics.mergedPrThroughputPerWeek,
                          cellClass: 'border-b border-[var(--sp-border)] py-2.5 pl-3',
                        },
                        {
                          label: 'Release Cadence',
                          labelContext: `${repo.fullName} Release Cadence`,
                          metric: summary.metrics.releaseIntervalDays,
                          cellClass: 'border-r border-[var(--sp-border)] py-2.5 pr-3',
                        },
                        {
                          label: 'CI / Sample',
                          labelContext: `${repo.fullName} Sampled CI Pass Rate`,
                          metric: summary.metrics.ciPassRatePct,
                          subLabel: summary.metrics.medianPrSizeLines.displayValue,
                          cellClass: 'py-2.5 pl-3',
                        },
                      ].map((cell) => (
                        <div key={cell.label} className={cell.cellClass}>
                          <dt className="flex items-center justify-between gap-1 text-xs font-semibold text-[var(--sp-text-muted)]">
                            <span>{cell.label}</span>
                            <ProvenanceBadge
                              iconOnly
                              provenance={cell.metric.provenance}
                              dataSource={cell.metric.dataSource}
                              boundaryDefinition={cell.metric.boundaryDefinition}
                              sampleSize={cell.metric.sampleSize}
                              labelContext={cell.labelContext}
                            />
                          </dt>
                          <dd className="mt-1 tabular-nums">
                            <span className="font-display text-lg font-bold whitespace-nowrap text-[var(--sp-text)]">
                              {cell.metric.displayValue}
                            </span>
                            {cell.subLabel ? (
                              <span className="block text-xs font-medium text-[var(--sp-text-muted)]">
                                {cell.subLabel}
                              </span>
                            ) : null}
                          </dd>
                        </div>
                      ))}
                    </dl>

                    {summary.objectives.length > 0 ? (
                      <div className="mt-2 divide-y divide-[var(--sp-border)]">
                        {summary.objectives.map((obj) => (
                          <ObjectiveSummaryRow key={obj.id} obj={obj} />
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--sp-border)] pt-3.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => syncMutation.mutate(repo.id)}
                        disabled={isSyncingThis}
                        aria-label={`Re-sync ${repo.fullName} from GitHub`}
                        className="sp-btn sp-btn-secondary min-h-9 px-3 text-xs"
                      >
                        <ArrowsClockwiseIcon
                          size={13}
                          className={isSyncingThis ? 'animate-spin' : ''}
                          aria-hidden="true"
                        />
                        <span>{isSyncingThis ? 'Syncing…' : 'Sync'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setRepoToDelete(item)}
                        aria-label={`Remove ${repo.fullName} from workspace`}
                        className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--sp-border-control)] bg-[var(--sp-surface)] text-[var(--sp-text-muted)] transition-colors hover:border-[var(--sp-rose-border)] hover:bg-[var(--sp-rose-bg)] hover:text-[var(--sp-rose-fg)]"
                      >
                        <TrashIcon size={14} aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectRepository(repo.id)}
                      className="sp-btn min-h-9 border border-[var(--sp-accent)] bg-[var(--sp-accent-soft)] px-3.5 text-xs font-bold text-[var(--sp-accent)] hover:bg-[var(--sp-accent)] hover:text-white"
                    >
                      <span>Open Workspace</span>
                      <ArrowRightIcon size={13} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {repositories.length > 0 ? (
        <section aria-labelledby="matrix-heading">
          <div className="mb-3.5">
            <h2
              id="matrix-heading"
              className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--sp-text)]"
            >
              Side-by-Side Delivery Comparison Matrix
            </h2>
            <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
              Select column headers to sort · select a repository slug to inspect pull request and
              release evidence
            </p>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Cross-profile comparison table"
            className="table-wrapper sp-card"
          >
            <table className="responsive-evidence-table text-left text-xs">
              <caption className="sr-only">
                Cross-repository delivery metrics comparison across tracked engineering profiles
              </caption>
              <thead>
                <tr className="border-b border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-xs text-[var(--sp-text-muted)]">
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Repository &amp; Streams
                  </th>
                  {(
                    [
                      { key: 'cycle', label: 'Cycle Time' },
                      { key: 'throughput', label: 'Throughput' },
                      { key: 'cadence', label: 'Release Gap' },
                      { key: 'size', label: 'Sampled Size' },
                      { key: 'busFactor', label: 'Bus Factor' },
                      { key: 'ci', label: 'CI Pass' },
                      { key: 'objectives', label: 'Objectives' },
                    ] as const
                  ).map(({ key, label }) => {
                    const active = sortField === key;
                    return (
                      <th
                        key={key}
                        scope="col"
                        aria-sort={
                          active
                            ? sortDir === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                        }
                        className="px-4 py-2 font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() => handleSortToggle(key)}
                          aria-label={`Sort by ${label}`}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 -mx-2 transition-colors hover:bg-[var(--sp-surface)] hover:text-[var(--sp-text)] ${
                            active ? 'text-[var(--sp-text)]' : 'text-[var(--sp-text-muted)]'
                          }`}
                        >
                          <span>{label}</span>
                          {active ? (
                            sortDir === 'asc' ? (
                              <SortAscendingIcon
                                size={13}
                                className="text-[var(--sp-accent)]"
                                aria-hidden="true"
                              />
                            ) : (
                              <SortDescendingIcon
                                size={13}
                                className="text-[var(--sp-accent)]"
                                aria-hidden="true"
                              />
                            )
                          ) : (
                            <ArrowsDownUpIcon
                              size={13}
                              className="text-[var(--sp-text-faint)]"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sp-border)]">
                {sortedRepositories.map(({ repository: repo, summary }) => {
                  const passedObjectives = summary.objectives.filter(
                    (obj) => obj.status === 'pass',
                  ).length;
                  const totalObjectives = summary.objectives.length;
                  const ProfileIcon = PROFILE_ICON[repo.profileType] ?? GitBranchIcon;

                  const bf = summary.distributions.busFactor;
                  const barColumns: Array<{
                    label: string;
                    displayValue: string;
                    barPct: number | null;
                    barTone?: string;
                    momentum?: MomentumDelta | null;
                    metricStatus?: string;
                    subText?: string;
                  }> = [
                    {
                      label: 'Cycle Time',
                      displayValue: summary.metrics.medianPrCycleTimeHours.displayValue,
                      barPct: Math.min(
                        100,
                        Math.round(
                          ((summary.metrics.medianPrCycleTimeHours.value ?? 0) /
                            matrixMaxima.cycle) *
                            100,
                        ),
                      ),
                      momentum: summary.distributions.momentum.cycleTime,
                      metricStatus: summary.metrics.medianPrCycleTimeHours.status,
                    },
                    {
                      label: 'Throughput',
                      displayValue: summary.metrics.mergedPrThroughputPerWeek.displayValue,
                      barPct: Math.min(
                        100,
                        Math.round(
                          ((summary.metrics.mergedPrThroughputPerWeek.value ?? 0) /
                            matrixMaxima.throughput) *
                            100,
                        ),
                      ),
                    },
                    {
                      label: 'Release Gap',
                      displayValue: summary.metrics.releaseIntervalDays.displayValue,
                      barPct: Math.min(
                        100,
                        Math.round(
                          ((summary.metrics.releaseIntervalDays.value ?? 0) /
                            matrixMaxima.cadence) *
                            100,
                        ),
                      ),
                    },
                    {
                      label: 'Sampled Size',
                      displayValue: summary.metrics.medianPrSizeLines.displayValue,
                      barPct: Math.min(
                        100,
                        Math.round(
                          ((summary.metrics.medianPrSizeLines.value ?? 0) / matrixMaxima.size) *
                            100,
                        ),
                      ),
                    },
                    {
                      label: 'Bus Factor',
                      displayValue:
                        bf.windowPrBusFactor !== null
                          ? `${bf.windowPrBusFactor} ${bf.windowPrBusFactor === 1 ? 'author' : 'authors'}`
                          : 'n/a',
                      barPct:
                        bf.top1AuthorSharePct !== null
                          ? Math.min(100, Math.round(bf.top1AuthorSharePct))
                          : null,
                      barTone:
                        bf.windowPrBusFactor === 1
                          ? 'bg-[var(--sp-amber-fg)]'
                          : 'bg-[var(--sp-accent)]',
                      subText:
                        bf.top1AuthorLogin && bf.top1AuthorSharePct !== null
                          ? `@${bf.top1AuthorLogin} (${bf.top1AuthorSharePct}%)`
                          : undefined,
                    },
                  ];

                  return (
                    <tr
                      key={repo.id}
                      className="transition-colors hover:bg-[var(--sp-surface-muted)]/60"
                    >
                      <th scope="row" className="px-5 py-3.5 font-normal">
                        <div className="flex items-center gap-2.5">
                          <ProfileIcon
                            size={16}
                            className="flex-none text-[var(--sp-accent)]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectRepository(repo.id)}
                              className="inline-flex min-h-8 items-center font-mono text-xs font-semibold text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                            >
                              {repo.fullName}
                            </button>
                            <span className="block text-xs text-[var(--sp-text-muted)]">
                              {repo.profileLabel} · {summary.availableTagStreams.length} stream
                              {summary.availableTagStreams.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                      </th>
                      {barColumns.map(
                        ({
                          label,
                          displayValue,
                          barPct,
                          barTone,
                          momentum,
                          metricStatus,
                          subText,
                        }) => (
                          <td key={label} data-label={label} className="px-4 py-3.5 tabular-nums">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-[var(--sp-text)]">
                                {displayValue}
                              </span>
                              {momentum ? (
                                <MomentumBadge
                                  momentum={momentum}
                                  metricStatus={metricStatus}
                                  showWindowLabel={false}
                                />
                              ) : null}
                            </div>
                            {barPct !== null ? (
                              <div
                                aria-hidden="true"
                                className="mt-1.5 h-1.5 w-20 overflow-hidden rounded-full bg-[var(--sp-border)]"
                              >
                                <div
                                  className={`h-full rounded-full ${barTone ?? 'bg-[var(--sp-accent)]'}`}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            ) : null}
                            {subText ? (
                              <span className="mt-1 block font-mono text-[10.5px] text-[var(--sp-text-muted)]">
                                {subText}
                              </span>
                            ) : null}
                          </td>
                        ),
                      )}
                      <td
                        data-label="CI Pass"
                        className="px-4 py-3.5 font-mono text-xs font-semibold text-[var(--sp-text)] tabular-nums"
                      >
                        {summary.metrics.ciPassRatePct.displayValue}
                      </td>
                      <td data-label="Objectives" className="px-4 py-3.5 tabular-nums">
                        {totalObjectives > 0 ? (
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              passedObjectives === totalObjectives
                                ? 'sp-tone-emerald'
                                : 'sp-tone-amber'
                            }`}
                          >
                            {passedObjectives}/{totalObjectives} pass
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--sp-text-faint)]">None</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="distinctions-heading" className="sp-card p-5 sm:p-6">
        <div className="mb-4">
          <h2
            id="distinctions-heading"
            className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--sp-text)]"
          >
            Provenance &amp; Measurement Boundaries
          </h2>
          <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
            Production stability metrics remain explicitly unavailable without deployment
            telemetry, never approximated from GitHub signals.
          </p>
        </div>

        <div className="grid gap-6 border-t border-[var(--sp-border)] pt-5 lg:grid-cols-2">
          <div>
            <h3 className="text-xs font-bold text-[var(--sp-text)]">
              Provenance Classifications
            </h3>
            <dl className="mt-3 space-y-2.5">
              {PROVENANCE_LEVELS.map(({ label, summary }) => {
                const { toneClass, icon: BadgeIcon } = PROVENANCE_STYLES[label];
                return (
                  <div key={label} className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
                    <dt className="shrink-0 sm:w-52">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClass}`}
                      >
                        <BadgeIcon size={12} weight="fill" aria-hidden="true" />
                        <span>{label}</span>
                      </span>
                    </dt>
                    <dd className="text-xs leading-relaxed text-[var(--sp-text-muted)]">{summary}</dd>
                  </div>
                );
              })}
            </dl>
          </div>

          <div className="border-t border-[var(--sp-border)] pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <h3 className="text-xs font-bold text-[var(--sp-text)]">
              Five Measurement Distinctions
            </h3>
            <ul className="mt-3 space-y-2.5">
              {MEASUREMENT_DISTINCTIONS.map(({ rule, icon: RuleIcon }) => (
                <li key={rule} className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--sp-text-silver)]">
                  <RuleIcon
                    size={15}
                    className="mt-0.5 flex-none text-[var(--sp-text-muted)]"
                    aria-hidden="true"
                  />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <dialog
        ref={deleteDialogRef}
        aria-labelledby={deleteTitleId}
        closedby="any"
        className="confirm-modal"
      >
        {repoToDelete ? (
          <div className="p-6">
            <div className="flex items-start gap-3">
              <WarningIcon
                size={20}
                weight="fill"
                className="mt-0.5 flex-none text-[var(--sp-rose-fg)]"
                aria-hidden="true"
              />
              <div>
                <h2
                  id={deleteTitleId}
                  className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--sp-text)]"
                >
                  Remove {repoToDelete.repository.fullName}?
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--sp-text-muted)]">
                  This removes the tracked repository and deletes its stored pull requests,
                  enrichment snapshots, releases, delivery objectives, and release annotations from
                  your workspace.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                ref={cancelDeleteButtonRef}
                type="button"
                autoFocus
                onClick={() => deleteDialogRef.current?.close()}
                className="sp-btn sp-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(repoToDelete.repository.id)}
                className="sp-btn sp-btn-danger"
              >
                {deleteMutation.isPending ? 'Removing…' : 'Remove Repository'}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
