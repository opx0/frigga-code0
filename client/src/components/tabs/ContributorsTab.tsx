import {
  ArrowsClockwiseIcon,
  ArrowSquareOutIcon,
  BugIcon,
  UsersThreeIcon,
  WarningIcon,
} from '../icons.ts';
import { useEffect } from 'react';
import type { RepositoryAnalyticsResult } from '../../types/api.ts';
import { CommitParticipationChart } from '../CommitParticipationChart.tsx';
import { ProvenanceBadge } from '../ProvenanceBadge.tsx';

interface ContributorsTabProps {
  data: RepositoryAnalyticsResult;
  onRequestContributors: (force?: boolean) => void;
  isLoadingContributors: boolean;
}

export function ContributorsTab({
  data,
  onRequestContributors,
  isLoadingContributors,
}: ContributorsTabProps) {
  const intel = data.extendedIntel?.contributorsAndIssues ?? null;

  useEffect(() => {
    if (!intel) {
      onRequestContributors(false);
    }
  }, [intel, onRequestContributors]);

  const busFactor = data.distributions.busFactor;
  const participation = intel?.participation;
  const issues = intel?.issues;

  return (
    <div className="space-y-4">
      <div className="sp-card flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
            Contributors, Bus Factor &amp; Issue Backlog Pressure
          </h2>
          <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
            Commit concentration, 52-week owner vs. community participation, and issue triage health
            {intel?.fetchedAt ? ` · cached ${new Date(intel.fetchedAt).toLocaleString()}` : ''}
          </p>
        </div>

        <button
          type="button"
          disabled={isLoadingContributors}
          onClick={() => onRequestContributors(true)}
          className="sp-btn sp-btn-secondary"
        >
          <ArrowsClockwiseIcon
            size={12}
            weight="bold"
            className={isLoadingContributors ? 'animate-spin' : ''}
            aria-hidden="true"
          />
          <span>{isLoadingContributors ? 'Refreshing…' : 'Refresh Contributors & Issues'}</span>
        </button>
      </div>

      {intel?.errorNote ? (
        <div role="status" className="sp-tone-amber flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs">
          <WarningIcon size={14} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
          <span>{intel.errorNote}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section aria-label="Bus factor and contributor share" className="sp-card min-w-0 p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <UsersThreeIcon size={17} className="text-[var(--sp-accent)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--sp-text)]">
                Bus Factor &amp; Top Contributors
              </h3>
            </div>
            <span className="rounded-full bg-[var(--sp-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--sp-text-silver)] tabular-nums">
              {busFactor.windowActiveAuthorCount} active PR authors in window
            </span>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--sp-text-muted)]">
                  Window PR Bus Factor (&gt;50%)
                </span>
                <ProvenanceBadge
                  iconOnly
                  provenance="Observed"
                  dataSource="Merged non-bot pull requests in the active analysis window"
                  boundaryDefinition="Minimum number of PR authors needed to account for more than 50% of merged non-bot PRs in the active window."
                  sampleSize={data.counts.mergedPullRequestsInWindow}
                  labelContext="Window PR Bus Factor"
                />
              </div>
              <p
                className={`mt-1 tabular-nums ${
                  busFactor.windowPrBusFactor !== null
                    ? `font-display text-xl font-extrabold ${
                        busFactor.windowPrBusFactor === 1
                          ? 'text-[var(--sp-amber-fg)]'
                          : 'text-[var(--sp-text)]'
                      }`
                    : 'text-xs font-semibold text-[var(--sp-text-muted)]'
                }`}
              >
                {busFactor.windowPrBusFactor !== null
                  ? `${busFactor.windowPrBusFactor} ${busFactor.windowPrBusFactor === 1 ? 'author' : 'authors'}`
                  : 'No merged PRs in window'}
              </p>
              <p className="mt-0.5 text-[10.5px] text-[var(--sp-text-muted)] tabular-nums">
                {busFactor.top1AuthorLogin && busFactor.top1AuthorSharePct !== null
                  ? `Top author: @${busFactor.top1AuthorLogin} (${busFactor.top1AuthorSharePct}%)`
                  : 'Min authors accounting for >50% merged PRs'}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--sp-text-muted)]">
                  Commit Bus Factor (&gt;50%)
                </span>
                <ProvenanceBadge
                  iconOnly
                  provenance="Observed (Sampled)"
                  dataSource="GitHub /contributors commit counts (top 30 contributors sampled)"
                  boundaryDefinition="Minimum number of contributors needed to account for more than 50% of commits among top 30 sampled contributors."
                  sampleSize={intel?.sampledContributorsCount ?? 0}
                  labelContext="Commit Bus Factor"
                />
              </div>
              <p
                className={`mt-1 tabular-nums ${
                  busFactor.allTimeCommitBusFactor !== null
                    ? `font-display text-xl font-extrabold ${
                        busFactor.allTimeCommitBusFactor === 1
                          ? 'text-[var(--sp-amber-fg)]'
                          : 'text-[var(--sp-text)]'
                      }`
                    : 'text-xs font-semibold text-[var(--sp-text-muted)]'
                }`}
              >
                {busFactor.allTimeCommitBusFactor !== null
                  ? `${busFactor.allTimeCommitBusFactor} ${busFactor.allTimeCommitBusFactor === 1 ? 'contributor' : 'contributors'}`
                  : 'Load contributors intel'}
              </p>
              <p className="mt-0.5 text-[10.5px] text-[var(--sp-text-muted)] tabular-nums">
                Min contributors accounting for &gt;50% sampled commits
              </p>
            </div>
          </div>

          {intel && intel.contributors.length > 0 ? (
            <>
              <div className="mt-2.5 grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Top-1 Share</span>
                  <p
                    className={`font-display mt-1 text-xl font-extrabold tabular-nums ${
                      (intel.top1SharePct ?? 0) >= 60
                        ? 'text-[var(--sp-rose-fg)]'
                        : 'text-[var(--sp-text)]'
                    }`}
                  >
                    {intel.top1SharePct !== null ? `${intel.top1SharePct}%` : 'n/a'}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Top-3 Share</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {intel.top3SharePct !== null ? `${intel.top3SharePct}%` : 'n/a'}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Sampled All-Time</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {intel.sampledContributorsCount}
                  </p>
                </div>
              </div>

              <ul className="mt-4 space-y-2">
                {intel.contributors.map((c) => (
                  <li
                    key={c.login}
                    className="relative overflow-hidden rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/30 px-3 py-2 text-xs"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--sp-bar-soft)]"
                      style={{ width: `${Math.max(4, Math.min(100, c.sharePct))}%` }}
                    />
                    <div className="relative flex items-center justify-between gap-2">
                      <a
                        href={c.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                      >
                        <span>{c.login}</span>
                        <ArrowSquareOutIcon size={10} weight="bold" aria-hidden="true" />
                      </a>
                      <span className="font-mono text-[11px] font-semibold text-[var(--sp-text)] tabular-nums">
                        {c.contributions} commits ({c.sharePct}%)
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
              {isLoadingContributors
                ? 'Loading contributor rankings…'
                : 'Click Refresh Contributors & Issues to inspect commit share.'}
            </p>
          )}
        </section>

        <div className="min-w-0 space-y-4">
          <section aria-label="52-week owner vs community participation" className="sp-card min-w-0 p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--sp-text)]">
                  52-Week Owner vs. Community Commit Split
                </h3>
                <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                  52-week commit activity split between repository owner and community
                </p>
              </div>
              {participation?.status === 'available' && participation.ownerSharePct !== null ? (
                <span className="rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--sp-text)] tabular-nums">
                  Owner {participation.ownerSharePct}%
                </span>
              ) : null}
            </div>

            <div className="mt-3.5">
              <CommitParticipationChart participation={participation} heightClass="h-28" />
            </div>
          </section>

          <section aria-label="Issue backlog pressure" className="sp-card p-5">
            <div className="flex items-center gap-2">
              <BugIcon size={17} className="text-[var(--sp-amber-fg)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--sp-text)]">
                Issue Backlog Pressure
              </h3>
            </div>

            {issues ? (
              <>
                <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                    <span className="text-[11px] text-[var(--sp-text-muted)]">Open / Closed (40)</span>
                    <p className="font-display mt-1 text-lg font-extrabold text-[var(--sp-text)] tabular-nums">
                      {issues.openSampledCount} / {issues.closedRecentCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                    <span className="text-[11px] text-[var(--sp-text-muted)]">Median close time</span>
                    <p className="font-display mt-1 text-lg font-extrabold text-[var(--sp-text)] tabular-nums">
                      {issues.medianCloseHours !== null ? `${issues.medianCloseHours}h` : 'n/a'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                    <span className="text-[11px] text-[var(--sp-text-muted)]">Bug-labeled %</span>
                    <p className="font-display mt-1 text-lg font-extrabold text-[var(--sp-text)] tabular-nums">
                      {issues.bugPct !== null ? `${issues.bugPct}%` : 'n/a'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                    <span className="text-[11px] text-[var(--sp-text-muted)]">Total repo open</span>
                    <p className="font-display mt-1 text-lg font-extrabold text-[var(--sp-text)] tabular-nums">
                      {data.repository.openIssuesCount ?? issues.openSampledCount}
                    </p>
                  </div>
                </div>

                {issues.untriagedOldest.length > 0 ? (
                  <div className="mt-4">
                    <p className="text-[11px] font-semibold text-[var(--sp-text-muted)]">
                      Oldest open / untriaged issues
                    </p>
                    <ul className="mt-2 divide-y divide-[var(--sp-border-rule)] rounded-xl border border-[var(--sp-border)]">
                      {issues.untriagedOldest.slice(0, 6).map((issue) => (
                        <li
                          key={issue.number}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <a
                            href={issue.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-0 truncate font-medium text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                          >
                            <span className="font-mono text-[var(--sp-text-muted)]">
                              #{issue.number}
                            </span>{' '}
                            {issue.title}
                          </a>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--sp-text-muted)] tabular-nums">
                            {issue.ageDays}d
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[var(--sp-text-muted)]">
                    No open issues sampled.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-xs text-[var(--sp-text-muted)]">
                {isLoadingContributors
                  ? 'Loading issues backlog…'
                  : 'Issue data not loaded yet.'}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
