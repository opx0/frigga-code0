import {
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  ClockIcon,
  GitPullRequestIcon,
  MagnifyingGlassIcon,
  RobotIcon,
  XCircleIcon,
} from '../icons.ts';
import { useEffect, useMemo, useState } from 'react';
import type { EvidenceSelection, RepositoryAnalyticsResult } from '../../types/api.ts';
import { ChangePhysicsScatter } from '../ChangePhysicsScatter.tsx';
import { PaginationBar } from '../PaginationBar.tsx';
import { ProvenanceBadge } from '../ProvenanceBadge.tsx';
import { PrSizeBucketsList } from '../PrSizeBucketsList.tsx';

interface CodeFlowTabProps {
  data: RepositoryAnalyticsResult;
  onInspectEvidence: (selection: EvidenceSelection) => void;
  onRequestOpenPrs: (force?: boolean) => void;
  isLoadingOpenPrs: boolean;
}

type PrLedgerFilter = 'all' | 'merged' | 'open' | 'reverts' | 'bots';
type SizeTier = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'n/a';
type LedgerCiStatus =
  | 'pass'
  | 'fail'
  | 'pending'
  | 'neutral'
  | 'none'
  | 'unknown'
  | 'unsampled'
  | 'open'
  | 'draft';

interface LedgerRow {
  kind: 'merged' | 'open';
  number: number;
  title: string;
  authorLogin: string;
  isBot: boolean;
  isRevert: boolean;
  draft: boolean;
  cycleOrAgeLabel: string;
  sizeTier: SizeTier;
  ciStatus: LedgerCiStatus;
  htmlUrl: string;
  sortDateMs: number;
}

const PAGE_SIZE = 10;

function computeSizeTier(totalLines: number | undefined): SizeTier {
  if (totalLines === undefined) return 'n/a';
  if (totalLines <= 10) return 'XS';
  if (totalLines <= 50) return 'S';
  if (totalLines <= 250) return 'M';
  if (totalLines <= 1000) return 'L';
  return 'XL';
}

export function CodeFlowTab({
  data,
  onInspectEvidence,
  onRequestOpenPrs,
  isLoadingOpenPrs,
}: CodeFlowTabProps) {
  const [ledgerFilter, setLedgerFilter] = useState<PrLedgerFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const openPrs = data.extendedIntel?.openPrs ?? null;
  useEffect(() => {
    if (!openPrs) {
      onRequestOpenPrs(false);
    }
  }, [openPrs, onRequestOpenPrs]);

  useEffect(() => {
    setPage(1);
  }, [ledgerFilter, searchQuery, data.repository.id, data.filters]);

  const m = data.metrics;

  const ledgerRows = useMemo<LedgerRow[]>(() => {
    const mergedRows: LedgerRow[] = data.evidence.pullRequests.map((pr) => ({
      kind: 'merged',
      number: pr.number,
      title: pr.title,
      authorLogin: pr.authorLogin,
      isBot: pr.isBot,
      isRevert: pr.isRevertHeuristic,
      draft: false,
      cycleOrAgeLabel: pr.cycleTimeHours !== null ? `${pr.cycleTimeHours}h cycle` : 'n/a',
      sizeTier: computeSizeTier(pr.enrichment?.totalLines),
      ciStatus: pr.enrichment?.ciStatus ?? 'unsampled',
      htmlUrl: pr.htmlUrl,
      sortDateMs: new Date(pr.mergedAtGh ?? pr.createdAtGh).getTime(),
    }));

    const openRows: LedgerRow[] = (openPrs?.items ?? []).map((pr) => ({
      kind: 'open',
      number: pr.number,
      title: pr.title,
      authorLogin: pr.authorLogin,
      isBot: pr.isBot,
      isRevert: false,
      draft: pr.draft,
      cycleOrAgeLabel: `${pr.ageDays}d open`,
      sizeTier: 'n/a',
      ciStatus: pr.draft ? 'draft' : 'open',
      htmlUrl: pr.htmlUrl,
      sortDateMs: new Date(pr.updatedAtGh).getTime(),
    }));

    const combined = [...openRows, ...mergedRows].sort((a, b) => b.sortDateMs - a.sortDateMs);
    const q = searchQuery.trim().toLowerCase();

    return combined.filter((row) => {
      if (ledgerFilter === 'merged' && row.kind !== 'merged') return false;
      if (ledgerFilter === 'open' && row.kind !== 'open') return false;
      if (ledgerFilter === 'reverts' && !row.isRevert) return false;
      if (ledgerFilter === 'bots' && !row.isBot) return false;
      if (!q) return true;
      return (
        String(row.number).includes(q) ||
        row.title.toLowerCase().includes(q) ||
        row.authorLogin.toLowerCase().includes(q)
      );
    });
  }, [data.evidence.pullRequests, openPrs, ledgerFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(ledgerRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = ledgerRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <section aria-label="Velocity and tail latency metrics" className="sp-card overflow-hidden">
        <div className="grid gap-px bg-[var(--sp-border)] sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'p50 (Median) PR Cycle Time', metric: m.medianPrCycleTimeHours },
            { label: 'p90 (Tail) PR Cycle Time', metric: m.p90PrCycleTimeHours },
            { label: 'Merged PR Throughput', metric: m.mergedPrThroughputPerWeek },
            {
              label: 'PR Rejection Rate (Closed Unmerged)',
              metric: m.prRejectionRatePct,
            },
          ].map(({ label, metric }) => (
            <div key={label} className="bg-[var(--sp-surface)] p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[var(--sp-text-muted)]">
                  {label}
                </span>
                <ProvenanceBadge
                  iconOnly
                  provenance={metric.provenance}
                  dataSource={metric.dataSource}
                  boundaryDefinition={metric.boundaryDefinition}
                  sampleSize={metric.sampleSize}
                  labelContext={label}
                />
              </div>
              <p className="font-display mt-2 text-2xl font-extrabold tracking-[-0.03em] text-[var(--sp-text)] tabular-nums">
                {metric.displayValue}
              </p>
              <p className="mt-1.5 font-mono text-[10.5px] text-[var(--sp-text-faint)] tabular-nums">
                n = {metric.sampleSize} · {metric.provenance}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Change physics scatter quadrant" className="sp-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
              Change Physics: PR Size × Cycle Time
            </h2>
            <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
              Log10 diff lines vs. review-to-merge cycle time across sampled merged PRs
            </p>
          </div>
          <ProvenanceBadge
            provenance="Observed (Sampled)"
            dataSource="Individual PR detail enrichment capped at latest 15 merged PRs"
            boundaryDefinition={m.medianPrSizeLines.boundaryDefinition}
            sampleSize={data.counts.enrichedPullRequestsInWindow}
            labelContext="Change Physics Scatter"
          />
        </div>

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
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="Open PR queue health" className="sp-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
                Open PR Queue Health
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                Current review queue backlog (up to 50 oldest-updated open PRs)
              </p>
            </div>
            <button
              type="button"
              disabled={isLoadingOpenPrs}
              onClick={() => onRequestOpenPrs(true)}
              className="sp-btn sp-btn-secondary"
            >
              <ArrowsClockwiseIcon
                size={12}
                weight="bold"
                className={isLoadingOpenPrs ? 'animate-spin' : ''}
                aria-hidden="true"
              />
              <span>{isLoadingOpenPrs ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>

          {openPrs ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Open sampled</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {openPrs.totalOpenSampled}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Ready / Draft</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {openPrs.readyCount}{' '}
                    <span className="text-xs font-semibold text-[var(--sp-text-muted)]">
                      / {openPrs.draftCount}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Median age</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {openPrs.medianAgeDays !== null ? `${openPrs.medianAgeDays}d` : 'n/a'}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Stale (≥14d)</span>
                  <p
                    className={`font-display mt-1 text-xl font-extrabold tabular-nums ${
                      openPrs.staleCount > 10
                        ? 'text-[var(--sp-amber-fg)]'
                        : 'text-[var(--sp-text)]'
                    }`}
                  >
                    {openPrs.staleCount}
                  </p>
                </div>
              </div>

              {openPrs.items.length > 0 ? (
                <div className="mt-4">
                  <p className="text-[11px] font-semibold text-[var(--sp-text-muted)]">
                    Oldest untouched open PRs
                  </p>
                  <ul className="mt-2 divide-y divide-[var(--sp-border-rule)] rounded-xl border border-[var(--sp-border)]">
                    {openPrs.items.slice(0, 5).map((pr) => (
                      <li
                        key={pr.number}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <a
                          href={pr.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-0 truncate font-medium text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                        >
                          <span className="font-mono text-[var(--sp-text-muted)]">
                            #{pr.number}
                          </span>{' '}
                          {pr.title}
                        </a>
                        <div className="flex shrink-0 items-center gap-2 tabular-nums">
                          {pr.draft ? (
                            <span className="rounded-full bg-[var(--sp-surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sp-text-muted)]">
                              Draft
                            </span>
                          ) : null}
                          <span className="font-mono text-[11px] font-semibold text-[var(--sp-text-silver)]">
                            {pr.ageDays}d
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-4 text-xs text-[var(--sp-text-muted)]">
                  Zero open pull requests found.
                </p>
              )}
            </>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
              {isLoadingOpenPrs
                ? 'Loading open PR queue from GitHub…'
                : 'Click Refresh to scan open pull requests.'}
            </p>
          )}
        </section>

        <section aria-label="Change magnitude sampled" className="sp-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
                Change Magnitude (Sampled ≤15 Merged PRs)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                Bounded PR diff enrichment preserving unauthenticated REST quotas
              </p>
            </div>
            <ProvenanceBadge
              provenance="Observed (Sampled)"
              dataSource="Individual PR detail enrichment capped at latest 15 merged PRs"
              boundaryDefinition={m.medianPrSizeLines.boundaryDefinition}
              sampleSize={data.counts.enrichedPullRequestsInWindow}
              labelContext="Change Magnitude"
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
              <span className="text-[11px] text-[var(--sp-text-muted)]">Median diff</span>
              <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                {m.medianPrSizeLines.displayValue}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
              <span className="text-[11px] text-[var(--sp-text-muted)]">Additions</span>
              <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-emerald-fg)] tabular-nums">
                {m.medianAdditions.displayValue}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
              <span className="text-[11px] text-[var(--sp-text-muted)]">Deletions</span>
              <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-rose-fg)] tabular-nums">
                {m.medianDeletions.displayValue}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
              <span className="text-[11px] text-[var(--sp-text-muted)]">Files / PR</span>
              <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                {m.medianChangedFiles.displayValue}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <PrSizeBucketsList
              buckets={data.distributions.prSizeBuckets}
              metric={m.medianPrSizeLines}
              onInspectEvidence={onInspectEvidence}
              compact
            />
          </div>
        </section>
      </div>

      <section aria-label="Pull request ledger" className="sp-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
              Pull Request Ledger
            </h2>
            <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
              {ledgerRows.length} matching records across merged window &amp; sampled open queue
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div role="group" aria-label="Filter PR ledger" className="sp-segmented">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'merged', label: 'Merged' },
                  { id: 'open', label: 'Open' },
                  { id: 'reverts', label: 'Reverts' },
                  { id: 'bots', label: 'Bots' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={ledgerFilter === opt.id}
                  onClick={() => setLedgerFilter(opt.id)}
                  className="sp-segmented-btn"
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <MagnifyingGlassIcon
                size={13}
                weight="bold"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--sp-text-faint)]"
                aria-hidden="true"
              />
              <label htmlFor="pr-ledger-search" className="sr-only">
                Search pull request ledger
              </label>
              <input
                id="pr-ledger-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter #, title, author…"
                className="min-h-8 w-52 rounded-full border border-[var(--sp-border-strong)] bg-[var(--sp-surface)] pr-3 pl-8 text-xs text-[var(--sp-text)] placeholder:text-[var(--sp-text-faint)] focus:border-[var(--sp-accent)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {pageRows.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
            No pull requests match the selected ledger filter.
          </p>
        ) : (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-label="Pull request ledger table"
              className="table-wrapper mt-4 rounded-xl border border-[var(--sp-border)]"
            >
              <table className="responsive-evidence-table text-left text-xs">
                <caption className="sr-only">Pull request flow ledger</caption>
                <thead>
                  <tr className="border-b border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/70 text-[11px] text-[var(--sp-text-muted)]">
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      PR
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Author
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Timing
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Size
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      CI / State
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sp-border)]">
                  {pageRows.map((row) => (
                    <tr
                      key={`${row.kind}-${row.number}`}
                      className="transition-colors hover:bg-[var(--sp-surface-muted)]/40"
                    >
                      <th scope="row" className="px-4 py-3 font-normal">
                        <a
                          href={row.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-start gap-1.5 font-semibold text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                        >
                          <GitPullRequestIcon
                            size={13}
                            className={`mt-0.5 flex-none ${
                              row.kind === 'open'
                                ? 'text-[var(--sp-sky-fg)]'
                                : 'text-[var(--sp-accent)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-mono text-[var(--sp-text-muted)]">
                              #{row.number}
                            </span>{' '}
                            {row.title}
                          </span>
                          <ArrowSquareOutIcon
                            size={11}
                            weight="bold"
                            className="mt-0.5 flex-none text-[var(--sp-text-faint)]"
                            aria-hidden="true"
                          />
                        </a>
                        {row.isRevert ? (
                          <span className="sp-tone-amber ml-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold">
                            <ArrowCounterClockwiseIcon size={10} aria-hidden="true" />
                            <span>Revert</span>
                          </span>
                        ) : null}
                      </th>
                      <td data-label="Author" className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--sp-text-silver)]">
                          {row.isBot ? (
                            <RobotIcon size={12} className="text-[var(--sp-amber-fg)]" aria-hidden="true" />
                          ) : null}
                          {row.authorLogin}
                        </span>
                      </td>
                      <td
                        data-label="Timing"
                        className="px-4 py-3 font-mono text-[11.5px] font-semibold text-[var(--sp-text)] tabular-nums"
                      >
                        {row.cycleOrAgeLabel}
                      </td>
                      <td data-label="Size" className="px-4 py-3">
                        <span className="rounded border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--sp-text)]">
                          {row.sizeTier}
                        </span>
                      </td>
                      <td data-label="CI / State" className="px-4 py-3">
                        {row.ciStatus === 'pass' ? (
                          <span className="sp-tone-emerald inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold">
                            <CheckCircleIcon size={11} weight="fill" aria-hidden="true" />
                            <span>pass</span>
                          </span>
                        ) : row.ciStatus === 'fail' ? (
                          <span className="sp-tone-rose inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold">
                            <XCircleIcon size={11} weight="fill" aria-hidden="true" />
                            <span>fail</span>
                          </span>
                        ) : row.ciStatus === 'open' || row.ciStatus === 'draft' ? (
                          <span className="sp-tone-sky inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold">
                            <ClockIcon size={11} aria-hidden="true" />
                            <span>{row.ciStatus}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--sp-text-faint)]">
                            {row.ciStatus}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <PaginationBar page={safePage} totalPages={totalPages} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
