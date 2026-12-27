import {
  ArrowCounterClockwiseIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  ClockIcon,
  LockIcon,
  MinusCircleIcon,
  PlusIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
  UsersThreeIcon,
  WarningIcon,
  XIcon,
} from '../icons.ts';
import { useId, useRef, useState } from 'react';
import { formatDateShort, formatDaysAgo } from '../../lib/format.ts';
import { useModalDialog } from '../../lib/webPlatform.ts';
import type {
  EvidenceSelection,
  MomentumDelta,
  ProvenancedMetric,
  RepositoryAnalyticsResult,
} from '../../types/api.ts';
import { ChangePhysicsScatter } from '../ChangePhysicsScatter.tsx';
import { CommitParticipationChart } from '../CommitParticipationChart.tsx';
import { CreateObjectiveForm } from '../CreateObjectiveForm.tsx';
import { ProvenanceBadge } from '../ProvenanceBadge.tsx';
import { PrSizeBucketsList } from '../PrSizeBucketsList.tsx';
import { WorkspaceVelocityChart } from '../WorkspaceVelocityChart.tsx';
import type { WorkspaceTabId } from '../WorkspaceTickerHeader.tsx';

type OverviewChartMode = 'velocity' | 'scatter' | 'commits' | 'size-tiers' | 'release-gaps';

interface OverviewTabProps {
  data: RepositoryAnalyticsResult;
  onInspectEvidence: (selection: EvidenceSelection) => void;
  onNavigateTab: (tab: WorkspaceTabId) => void;
  onRequestIntel: (scope: 'contributors' | 'flow') => void;
  isLoadingIntel: boolean;
}

function KpiCell({
  label,
  value,
  subValue,
  metric,
  momentum,
  onInspect,
}: {
  label: string;
  value: string;
  subValue?: string;
  metric: ProvenancedMetric<number | null>;
  momentum?: MomentumDelta | null;
  onInspect?: () => void;
}) {
  const canInspect =
    Boolean(onInspect) && metric.evidenceType !== 'none' && metric.evidenceIds.length > 0;
  const showMomentum =
    Boolean(momentum) &&
    momentum?.direction !== 'insufficient' &&
    momentum?.percentDelta !== null;

  const momentumTone =
    momentum?.direction === 'improved'
      ? 'sp-tone-emerald'
      : momentum?.direction === 'regressed'
        ? 'sp-tone-rose'
        : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-muted)]';

  return (
    <div className="flex min-w-0 flex-col justify-between bg-[var(--sp-surface)] p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-[var(--sp-text-muted)]">{label}</span>
        <ProvenanceBadge
          iconOnly
          provenance={metric.provenance}
          dataSource={metric.dataSource}
          boundaryDefinition={metric.boundaryDefinition}
          sampleSize={metric.sampleSize}
          labelContext={metric.label}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        <p className="font-display text-[26px] font-extrabold leading-none tracking-[-0.03em] text-[var(--sp-text)] tabular-nums">
          {value}
        </p>
        {subValue ? (
          <span className="text-xs font-semibold text-[var(--sp-text-silver)] tabular-nums">
            {subValue}
          </span>
        ) : null}
      </div>

      {showMomentum && momentum && momentum.percentDelta !== null ? (
        <div className="mt-1.5">
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums ${momentumTone}`}
          >
            {momentum.percentDelta > 0 ? '+' : ''}
            {momentum.percentDelta}% {momentum.windowLabel}
          </span>
        </div>
      ) : null}

      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--sp-text-faint)]">
        <span className="truncate font-medium">{metric.provenance}</span>
        {canInspect ? (
          <button
            type="button"
            onClick={onInspect}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--sp-accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--sp-accent)] transition-colors hover:bg-[var(--sp-brand)] hover:text-[var(--sp-brand-ink)]"
          >
            <span>Trace</span>
            <ArrowUpRightIcon size={10} weight="bold" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function OverviewTab({
  data,
  onInspectEvidence,
  onNavigateTab,
  onRequestIntel,
  isLoadingIntel,
}: OverviewTabProps) {
  const [chartMode, setChartMode] = useState<OverviewChartMode>('velocity');
  const [addObjOpen, setAddObjOpen] = useState(false);
  const [boundariesOpen, setBoundariesOpen] = useState(false);

  const addDialogRef = useRef<HTMLDialogElement | null>(null);
  const addCancelRef = useRef<HTMLButtonElement | null>(null);
  const addTitleId = useId();

  const boundariesDialogRef = useRef<HTMLDialogElement | null>(null);
  const boundariesCloseRef = useRef<HTMLButtonElement | null>(null);
  const boundariesTitleId = useId();

  useModalDialog(addDialogRef, addCancelRef, addObjOpen, () => setAddObjOpen(false));
  useModalDialog(boundariesDialogRef, boundariesCloseRef, boundariesOpen, () =>
    setBoundariesOpen(false),
  );

  const m = data.metrics;
  const revertPrSet = new Set(
    data.evidence.pullRequests.filter((pr) => pr.isRevertHeuristic).map((pr) => pr.number),
  );

  const streamLabel =
    data.filters.tagStream === 'all' ? 'All streams' : data.filters.tagStream;

  const sizePlusCiValue =
    m.medianPrSizeLines.status === 'ok' ? m.medianPrSizeLines.displayValue : 'n/a';
  const sizePlusCiSub =
    m.ciPassRatePct.status === 'ok' ? `· ${m.ciPassRatePct.displayValue} CI` : undefined;

  const recentReleasesWithGaps = data.evidence.releases.slice(0, 12).reverse();
  const maxReleaseGap = Math.max(
    1,
    ...recentReleasesWithGaps.map((r) => r.intervalDaysFromPrevious ?? 0),
  );

  const participation = data.extendedIntel?.contributorsAndIssues?.participation;
  const contributorsIntel = data.extendedIntel?.contributorsAndIssues;
  const openPrsIntel = data.extendedIntel?.openPrs;

  const latestRel = data.distributions.latestReleaseSummary;
  const latestReleaseText = latestRel
    ? `Shipped ${formatDaysAgo(latestRel.daysSinceRelease)} (${latestRel.tagName})`
    : 'No releases in history';

  return (
    <div className="space-y-4">
      <section aria-label="Primary repository KPIs" className="sp-card overflow-hidden">
        <div className="grid gap-px bg-[var(--sp-border)] sm:grid-cols-2 xl:grid-cols-4">
          <KpiCell
            label="Median PR Cycle Time"
            value={m.medianPrCycleTimeHours.displayValue}
            metric={m.medianPrCycleTimeHours}
            momentum={data.distributions.momentum?.cycleTime}
            onInspect={() =>
              onInspectEvidence({
                title: m.medianPrCycleTimeHours.label,
                subtitle: `${m.medianPrCycleTimeHours.provenance} · n = ${m.medianPrCycleTimeHours.sampleSize}`,
                metric: m.medianPrCycleTimeHours,
                evidenceType: 'pull_requests',
                evidenceIds: m.medianPrCycleTimeHours.evidenceIds,
              })
            }
          />
          <KpiCell
            label="Merged PR Throughput"
            value={m.mergedPrThroughputPerWeek.displayValue}
            metric={m.mergedPrThroughputPerWeek}
            momentum={data.distributions.momentum?.throughput}
            onInspect={() =>
              onInspectEvidence({
                title: m.mergedPrThroughputPerWeek.label,
                subtitle: `${m.mergedPrThroughputPerWeek.provenance} · n = ${m.mergedPrThroughputPerWeek.sampleSize}`,
                metric: m.mergedPrThroughputPerWeek,
                evidenceType: 'pull_requests',
                evidenceIds: m.mergedPrThroughputPerWeek.evidenceIds,
              })
            }
          />
          <KpiCell
            label={`Release Cadence (${streamLabel})`}
            value={m.releaseIntervalDays.displayValue}
            metric={m.releaseIntervalDays}
            momentum={data.distributions.momentum?.releaseInterval}
            onInspect={() =>
              onInspectEvidence({
                title: m.releaseIntervalDays.label,
                subtitle: `${m.releaseIntervalDays.provenance} · ${streamLabel}`,
                metric: m.releaseIntervalDays,
                evidenceType: 'releases',
                evidenceIds: m.releaseIntervalDays.evidenceIds,
              })
            }
          />
          <KpiCell
            label="Sampled Diff · CI Pass Rate"
            value={sizePlusCiValue}
            subValue={sizePlusCiSub}
            metric={m.ciPassRatePct.status === 'ok' ? m.ciPassRatePct : m.medianPrSizeLines}
            onInspect={() =>
              onInspectEvidence({
                title: 'Sampled PR Size & CI Check Runs',
                subtitle: `Latest ${data.counts.enrichedPullRequestsInWindow} merged PRs`,
                metric: m.ciPassRatePct,
                evidenceType: 'pull_requests',
                evidenceIds: m.medianPrSizeLines.evidenceIds,
              })
            }
          />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.85fr_1fr] lg:items-start">
        <section aria-label="Primary repository trend chart" className="sp-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-[-0.02em] text-[var(--sp-text)]">
                {chartMode === 'velocity' && 'PR Velocity & Weekly Merge Pulse'}
                {chartMode === 'scatter' && 'Change Physics: PR Size × Cycle Time'}
                {chartMode === 'commits' && '52-Week Commit Cadence (Owner vs. Community)'}
                {chartMode === 'size-tiers' && 'Sampled PR Size Tier Distribution'}
                {chartMode === 'release-gaps' && `Release Cadence Gaps (${streamLabel})`}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                {chartMode === 'velocity' &&
                  'Click any week column below the curve to inspect backing PRs.'}
                {chartMode === 'scatter' &&
                  'Log-scaled diff lines vs. cycle time across sampled merged PRs. Select any dot to inspect evidence.'}
                {chartMode === 'commits' &&
                  '52-week commit activity split between repository owner and community.'}
                {chartMode === 'size-tiers' &&
                  'Click any XS to XL tier to inspect sampled PR diffs.'}
                {chartMode === 'release-gaps' &&
                  'Days elapsed between consecutive releases inside each stream.'}
              </p>
            </div>

            <div role="group" aria-label="Overview chart mode" className="sp-segmented">
              {(
                [
                  { id: 'velocity', label: 'PR Velocity' },
                  { id: 'scatter', label: 'Size × Cycle' },
                  { id: 'commits', label: 'Commit Cadence' },
                  { id: 'size-tiers', label: 'PR Size Tiers' },
                  { id: 'release-gaps', label: 'Release Gaps' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={chartMode === opt.id}
                  onClick={() => setChartMode(opt.id)}
                  className="sp-segmented-btn"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {chartMode === 'velocity' ? (
            <WorkspaceVelocityChart
              timeline={data.distributions.velocityTimeline}
              revertPrSet={revertPrSet}
              onSelectWeek={(slot) =>
                onInspectEvidence({
                  title: `Week of ${slot.weekStart}`,
                  subtitle: `${slot.mergedCount} merged PRs · Median cycle ${slot.medianCycleTimeHours ?? 'n/a'} hrs`,
                  metric: m.mergedPrThroughputPerWeek,
                  evidenceType: 'pull_requests',
                  evidenceIds: slot.prNumbers,
                })
              }
            />
          ) : null}

          {chartMode === 'scatter' ? (
            <ChangePhysicsScatter
              pullRequests={data.evidence.pullRequests}
              onSelectPr={(pr) =>
                onInspectEvidence({
                  title: `PR #${pr.number}: ${pr.title}`,
                  subtitle: `${m.medianPrSizeLines.provenance} · ${pr.enrichment?.totalLines ?? 0} lines · ${pr.cycleTimeHours ?? 'n/a'}h cycle`,
                  metric: m.medianPrSizeLines,
                  evidenceType: 'pull_requests',
                  evidenceIds: [pr.number],
                })
              }
            />
          ) : null}

          {chartMode === 'commits' ? (
            <div className="mt-4">
              <CommitParticipationChart
                participation={participation}
                showTimeframeLabel
                onRequestLoad={() => onRequestIntel('contributors')}
                isLoading={isLoadingIntel}
              />
            </div>
          ) : null}

          {chartMode === 'size-tiers' ? (
            <div className="mt-4">
              <PrSizeBucketsList
                buckets={data.distributions.prSizeBuckets}
                metric={m.medianPrSizeLines}
                onInspectEvidence={onInspectEvidence}
              />
            </div>
          ) : null}

          {chartMode === 'release-gaps' ? (
            <div className="mt-4">
              {recentReleasesWithGaps.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
                  No releases in the active filter window.
                </p>
              ) : (
                <div className="space-y-2">
                  {recentReleasesWithGaps.map((rel) => {
                    const gap = rel.intervalDaysFromPrevious;
                    const fill =
                      gap !== null ? Math.max(5, Math.round((gap / maxReleaseGap) * 100)) : 0;
                    return (
                      <button
                        key={rel.githubReleaseId}
                        type="button"
                        onClick={() =>
                          onInspectEvidence({
                            title: `Release ${rel.tagName}`,
                            subtitle: `${rel.tagStream} · published ${formatDateShort(rel.publishedAtGh)}`,
                            metric: m.releaseIntervalDays,
                            evidenceType: 'releases',
                            evidenceIds: [rel.githubReleaseId],
                          })
                        }
                        className="relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/35 px-3.5 py-2 text-left text-xs transition-colors hover:border-[var(--sp-accent)]"
                      >
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--sp-bar-soft)]"
                          style={{ width: `${fill}%` }}
                        />
                        <div className="relative flex min-w-0 items-center gap-2">
                          <span className="truncate font-mono font-semibold text-[var(--sp-text)]">
                            {rel.tagName}
                          </span>
                          <span className="rounded-full bg-[var(--sp-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--sp-text-muted)]">
                            {rel.tagStream}
                          </span>
                        </div>
                        <span className="relative shrink-0 font-mono text-[11px] font-semibold text-[var(--sp-text)] tabular-nums">
                          {gap !== null ? `${gap}d gap` : 'baseline'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </section>

        <aside
          aria-label="Health and risk snapshot"
          className="sp-card divide-y divide-[var(--sp-border-rule)]"
        >
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-[var(--sp-text)]">Delivery Objectives</h2>
              <button
                type="button"
                onClick={() => setAddObjOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--sp-border-control)] bg-[var(--sp-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sp-accent)] hover:border-[var(--sp-accent)] hover:bg-[var(--sp-accent-soft)]"
              >
                <PlusIcon size={11} weight="bold" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {data.objectives.length === 0 ? (
              <p className="mt-2.5 text-xs text-[var(--sp-text-muted)]">
                No delivery objectives configured yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {data.objectives.map((obj) => {
                  const pct =
                    obj.actualValue !== null && obj.targetValue > 0
                      ? Math.min(100, Math.round((obj.actualValue / obj.targetValue) * 100))
                      : 0;
                  return (
                    <div
                      key={obj.id}
                      className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                        obj.status === 'pass'
                          ? 'sp-tone-emerald'
                          : obj.status === 'breach'
                            ? 'sp-tone-rose'
                            : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          {obj.status === 'pass' ? (
                            <CheckCircleIcon
                              size={12}
                              weight="fill"
                              className="flex-none"
                              aria-hidden="true"
                            />
                          ) : obj.status === 'breach' ? (
                            <WarningIcon
                              size={12}
                              weight="fill"
                              className="flex-none"
                              aria-hidden="true"
                            />
                          ) : (
                            <MinusCircleIcon size={12} className="flex-none" aria-hidden="true" />
                          )}
                          <span className="truncate">{obj.label}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums">
                          {obj.actualValue !== null ? `${obj.actualValue}` : 'n/a'} /{' '}
                          {obj.comparator === 'lte' ? '≤' : '≥'}
                          {obj.targetValue} {obj.unit}
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-current/15"
                      >
                        <div
                          className="h-full rounded-full bg-current opacity-80"
                          style={{ width: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--sp-text)]">
                <UsersThreeIcon size={14} className="text-[var(--sp-accent)]" aria-hidden="true" />
                <span>Bus Factor Alert</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('contributors')}
                className="text-[11px] font-semibold text-[var(--sp-accent)] hover:underline"
              >
                Details
              </button>
            </div>

            {contributorsIntel && contributorsIntel.top1SharePct !== null ? (
              <div className="mt-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between tabular-nums">
                  <span className="text-[var(--sp-text-muted)]">Top-1 contributor share</span>
                  <span
                    className={`font-mono font-bold ${
                      contributorsIntel.top1SharePct >= 60
                        ? 'text-[var(--sp-rose-fg)]'
                        : contributorsIntel.top1SharePct >= 40
                          ? 'text-[var(--sp-amber-fg)]'
                          : 'text-[var(--sp-emerald-fg)]'
                    }`}
                  >
                    {contributorsIntel.top1SharePct}%
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--sp-surface-muted)]"
                >
                  <div
                    className={`h-full rounded-full ${
                      contributorsIntel.top1SharePct >= 60
                        ? 'bg-[var(--sp-rose-fg)]'
                        : contributorsIntel.top1SharePct >= 40
                          ? 'bg-[var(--sp-amber-fg)]'
                          : 'bg-[var(--sp-accent)]'
                    }`}
                    style={{ width: `${Math.min(100, contributorsIntel.top1SharePct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--sp-text-muted)] tabular-nums">
                  <span>
                    Top-3 share:{' '}
                    <strong className="font-semibold text-[var(--sp-text)]">
                      {contributorsIntel.top3SharePct ?? 'n/a'}%
                    </strong>
                  </span>
                  <span>
                    {contributorsIntel.top1SharePct >= 60
                      ? 'High solo concentration'
                      : contributorsIntel.top1SharePct >= 40
                        ? 'Moderate concentration'
                        : 'Healthy distribution'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-[var(--sp-text-muted)]">
                <span>
                  {data.distributions.activePrAuthors.length > 0
                    ? `${data.distributions.activePrAuthors.length} active PR authors in window`
                    : 'Commit share not loaded'}
                </span>
                <button
                  type="button"
                  disabled={isLoadingIntel}
                  onClick={() => onRequestIntel('contributors')}
                  className="shrink-0 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sp-accent)] hover:border-[var(--sp-accent)]"
                >
                  {isLoadingIntel ? 'Loading…' : 'Check share'}
                </button>
              </div>
            )}
          </div>

          <div className="p-4">
            <h2 className="text-xs font-bold text-[var(--sp-text)]">Active Flags</h2>
            <ul className="mt-2.5 space-y-2 text-xs">
              <li className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab('code-flow')}
                  className="inline-flex items-center gap-1.5 text-[var(--sp-text-muted)] hover:text-[var(--sp-text)]"
                >
                  <ClockIcon size={13} className="text-[var(--sp-amber-fg)]" aria-hidden="true" />
                  <span>Stale open PRs (≥14d)</span>
                </button>
                {openPrsIntel ? (
                  <strong className="font-mono font-bold text-[var(--sp-text)] tabular-nums">
                    {openPrsIntel.staleCount}
                  </strong>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestIntel('flow')}
                    className="text-[11px] font-semibold text-[var(--sp-accent)] hover:underline"
                  >
                    Scan queue
                  </button>
                )}
              </li>

              <li className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onInspectEvidence({
                      title: m.revertHeuristicPrs.label,
                      subtitle: `${m.revertHeuristicPrs.provenance}`,
                      metric: m.revertHeuristicPrs,
                      evidenceType: 'pull_requests',
                      evidenceIds: m.revertHeuristicPrs.evidenceIds,
                    })
                  }
                  className="inline-flex items-center gap-1.5 text-[var(--sp-text-muted)] hover:text-[var(--sp-text)]"
                >
                  <ArrowCounterClockwiseIcon
                    size={13}
                    className="text-[var(--sp-amber-fg)]"
                    aria-hidden="true"
                  />
                  <span>Revert / corrective PRs</span>
                </button>
                <strong className="font-mono font-bold text-[var(--sp-text)] tabular-nums">
                  {m.revertHeuristicPrs.displayValue}
                </strong>
              </li>

              <li className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab('releases')}
                  className="inline-flex items-center gap-1.5 text-[var(--sp-text-muted)] hover:text-[var(--sp-text)]"
                >
                  <RocketLaunchIcon
                    size={13}
                    className="text-[var(--sp-accent)]"
                    aria-hidden="true"
                  />
                  <span>Latest release</span>
                </button>
                <span className="truncate font-mono text-[11px] font-semibold text-[var(--sp-text)] tabular-nums">
                  {latestReleaseText}
                </span>
              </li>
            </ul>
          </div>
        </aside>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/60 px-4 py-2.5 text-xs text-[var(--sp-text-muted)]">
        <span className="inline-flex items-center gap-2">
          <LockIcon size={13} aria-hidden="true" />
          <span>
            GitHub REST cannot observe production deployments, incidents, or private traffic.
            Stability metrics stay explicitly unavailable.
          </span>
        </span>
        <button
          type="button"
          onClick={() => setBoundariesOpen(true)}
          className="shrink-0 font-semibold text-[var(--sp-accent)] hover:underline"
        >
          View 5 measurement boundaries
        </button>
      </footer>

      <dialog
        ref={addDialogRef}
        aria-labelledby={addTitleId}
        closedby="any"
        className="confirm-modal"
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id={addTitleId}
                className="font-display text-lg font-bold tracking-[-0.02em] text-[var(--sp-text)]"
              >
                Add Delivery Objective
              </h2>
              <p className="mt-1 text-xs text-[var(--sp-text-muted)]">
                Saved in your workspace and evaluated live against {data.repository.fullName}.
              </p>
            </div>
            <button
              ref={addCancelRef}
              type="button"
              autoFocus
              onClick={() => addDialogRef.current?.close()}
              aria-label="Close modal"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--sp-border)] text-[var(--sp-text-muted)] hover:text-[var(--sp-text)]"
            >
              <XIcon size={14} weight="bold" aria-hidden="true" />
            </button>
          </div>

          {addObjOpen ? (
            <CreateObjectiveForm
              repositoryId={data.repository.id}
              objectives={data.objectives}
              variant="modal"
              onCreated={() => addDialogRef.current?.close()}
              onCancel={() => addDialogRef.current?.close()}
            />
          ) : null}
        </div>
      </dialog>

      <dialog
        ref={boundariesDialogRef}
        aria-labelledby={boundariesTitleId}
        closedby="any"
        className="confirm-modal"
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheckIcon
                size={18}
                weight="duotone"
                className="text-[var(--sp-accent)]"
                aria-hidden="true"
              />
              <h2
                id={boundariesTitleId}
                className="font-display text-lg font-bold tracking-[-0.02em] text-[var(--sp-text)]"
              >
                5 Measurement Boundaries
              </h2>
            </div>
            <button
              ref={boundariesCloseRef}
              type="button"
              autoFocus
              onClick={() => boundariesDialogRef.current?.close()}
              aria-label="Close boundaries modal"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--sp-border)] text-[var(--sp-text-muted)] hover:text-[var(--sp-text)]"
            >
              <XIcon size={14} weight="bold" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 text-xs text-[var(--sp-text-muted)]">
            Private traffic, Dependabot vulnerability alerts, secret scanning alerts, and
            production deploy/incident telemetry require maintainer scopes or external ops tools.
          </p>
          <ol className="mt-4 space-y-2 text-xs text-[var(--sp-text-silver)]">
            {data.measurementDistinctions.map((rule, idx) => (
              <li
                key={rule}
                className="flex gap-2.5 rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 p-2.5"
              >
                <span className="font-mono text-[11px] font-bold text-[var(--sp-accent)]">
                  {idx + 1}.
                </span>
                <span>{rule}</span>
              </li>
            ))}
          </ol>
        </div>
      </dialog>
    </div>
  );
}
