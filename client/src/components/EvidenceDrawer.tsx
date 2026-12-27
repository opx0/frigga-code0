import {
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  CaretRightIcon,
  CheckCircleIcon,
  ClockIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  MagnifyingGlassIcon,
  RobotIcon,
  TagIcon,
  XCircleIcon,
  XIcon,
} from './icons.ts';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatDateShort } from '../lib/format.ts';
import { useModalDialog } from '../lib/webPlatform.ts';
import type {
  EnrichedPrEvidence,
  EvidenceSelection,
  ReleaseEvidence,
} from '../types/api.ts';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';

interface EvidenceDrawerProps {
  selection: EvidenceSelection | null;
  pullRequests: EnrichedPrEvidence[];
  releases: ReleaseEvidence[];
  onClose: () => void;
}

type PrSortMode = 'default' | 'cycle_desc' | 'diff_desc';
type PrFilterMode = 'all' | 'corrective' | 'ci_fail' | 'self_merged' | 'no_comments';

function parsePrSortMode(raw: string): PrSortMode | null {
  if (raw === 'default' || raw === 'cycle_desc' || raw === 'diff_desc') {
    return raw;
  }
  return null;
}

function resolveSelfMerged(pr: EnrichedPrEvidence): boolean | null {
  if (!pr.enrichment) return null;
  if (pr.enrichment.isSelfMerged !== undefined && pr.enrichment.isSelfMerged !== null) {
    return pr.enrichment.isSelfMerged;
  }
  if (pr.enrichment.mergedByLogin) {
    return pr.enrichment.mergedByLogin.toLowerCase() === pr.authorLogin.toLowerCase();
  }
  return null;
}

function resolveTotalComments(pr: EnrichedPrEvidence): number | null {
  if (!pr.enrichment) return null;
  if (pr.enrichment.commentsCount != null || pr.enrichment.reviewCommentsCount != null) {
    return (pr.enrichment.commentsCount ?? 0) + (pr.enrichment.reviewCommentsCount ?? 0);
  }
  return null;
}

export function EvidenceDrawer({
  selection,
  pullRequests,
  releases,
  onClose,
}: EvidenceDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const [searchQuery, setSearchQuery] = useState('');
  const [prFilterMode, setPrFilterMode] = useState<PrFilterMode>('all');
  const [prSortMode, setPrSortMode] = useState<PrSortMode>('default');
  const [expandedCheckRunPrs, setExpandedCheckRunPrs] = useState<Set<number>>(new Set());

  useEffect(() => {
    setSearchQuery('');
    setPrFilterMode('all');
    setPrSortMode('default');
    setExpandedCheckRunPrs(new Set());
  }, [selection]);

  useModalDialog(dialogRef, closeButtonRef, Boolean(selection), onClose);

  const idSet = useMemo(() => new Set(selection?.evidenceIds ?? []), [selection]);

  const scopedPrs = useMemo(() => {
    if (selection?.evidenceType !== 'pull_requests') return [];
    return pullRequests.filter((pr) => idSet.has(pr.number));
  }, [selection, pullRequests, idSet]);

  const hasMergerDataInScope = useMemo(
    () =>
      scopedPrs.some(
        (pr) =>
          pr.enrichment !== null &&
          (pr.enrichment.mergedByLogin != null || resolveSelfMerged(pr) !== null),
      ),
    [scopedPrs],
  );

  const hasCommentDataInScope = useMemo(
    () => scopedPrs.some((pr) => resolveTotalComments(pr) !== null),
    [scopedPrs],
  );

  const prFilterOptions = useMemo(() => {
    const base: Array<{ id: PrFilterMode; label: string }> = [
      { id: 'all', label: 'All' },
      { id: 'corrective', label: 'Corrective' },
      { id: 'ci_fail', label: 'CI Failed' },
    ];
    if (hasMergerDataInScope) {
      base.push({ id: 'self_merged', label: 'Self-merged only' });
    }
    if (hasCommentDataInScope) {
      base.push({ id: 'no_comments', label: 'No comments' });
    }
    return base;
  }, [hasMergerDataInScope, hasCommentDataInScope]);

  const matchedPrs = useMemo(() => {
    if (selection?.evidenceType !== 'pull_requests') return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = scopedPrs.filter((pr) => {
      if (prFilterMode === 'corrective' && !pr.isRevertHeuristic) return false;
      if (prFilterMode === 'ci_fail' && pr.enrichment?.ciStatus !== 'fail') return false;
      if (prFilterMode === 'self_merged' && resolveSelfMerged(pr) !== true) return false;
      if (prFilterMode === 'no_comments' && resolveTotalComments(pr) !== 0) return false;
      if (!q) return true;
      return (
        String(pr.number).includes(q) ||
        pr.title.toLowerCase().includes(q) ||
        pr.authorLogin.toLowerCase().includes(q)
      );
    });

    if (prSortMode === 'cycle_desc') {
      return [...filtered].sort((a, b) => (b.cycleTimeHours ?? -1) - (a.cycleTimeHours ?? -1));
    }
    if (prSortMode === 'diff_desc') {
      return [...filtered].sort(
        (a, b) => (b.enrichment?.totalLines ?? -1) - (a.enrichment?.totalLines ?? -1),
      );
    }
    return filtered;
  }, [selection, scopedPrs, searchQuery, prFilterMode, prSortMode]);

  const matchedReleases = useMemo(() => {
    if (selection?.evidenceType !== 'releases') return [];
    const q = searchQuery.trim().toLowerCase();
    return releases
      .filter((rel) => idSet.has(rel.githubReleaseId))
      .filter((rel) => {
        if (!q) return true;
        return (
          rel.tagName.toLowerCase().includes(q) ||
          rel.tagStream.toLowerCase().includes(q) ||
          (rel.annotation?.classification.toLowerCase().includes(q) ?? false) ||
          (rel.annotation?.note.toLowerCase().includes(q) ?? false)
        );
      });
  }, [selection, releases, idSet, searchQuery]);

  const visibleCount =
    selection?.evidenceType === 'pull_requests' ? matchedPrs.length : matchedReleases.length;

  const toggleAllCheckRuns = (prNumber: number) => {
    setExpandedCheckRunPrs((prev) => {
      const next = new Set(prev);
      if (next.has(prNumber)) next.delete(prNumber);
      else next.add(prNumber);
      return next;
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      closedby="any"
      className="evidence-drawer"
    >
      {selection ? (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--sp-border)] px-6 py-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-md bg-[var(--sp-accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--sp-accent)]">
                  Evidence Drilldown
                </span>
                <span className="text-xs font-semibold text-[var(--sp-text-muted)] tabular-nums">
                  {selection.evidenceIds.length} linked records
                </span>
              </div>
              <h2
                id={titleId}
                className="font-display mt-2 text-2xl font-bold tracking-[-0.02em] text-[var(--sp-text)]"
              >
                {selection.title}
              </h2>
              <p className="mt-1 text-xs text-[var(--sp-text-muted)]">{selection.subtitle}</p>
              {selection.metric ? (
                <div className="mt-3">
                  <ProvenanceBadge
                    provenance={selection.metric.provenance}
                    dataSource={selection.metric.dataSource}
                    boundaryDefinition={selection.metric.boundaryDefinition}
                    sampleSize={selection.metric.sampleSize}
                    labelContext={selection.metric.label}
                  />
                </div>
              ) : null}
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              aria-label="Close evidence drawer"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--sp-border-control)] bg-[var(--sp-surface)] text-[var(--sp-text-silver)] transition-colors hover:bg-[var(--sp-surface-muted)] hover:text-[var(--sp-text)]"
            >
              <XIcon size={16} className="flex-none" aria-hidden="true" />
            </button>
          </div>

          {selection.metric ? (
            <div className="border-b border-[var(--sp-border)] bg-[var(--sp-accent-soft)] px-6 py-3 text-xs leading-relaxed text-[var(--sp-text-silver)]">
              <strong className="font-semibold text-[var(--sp-accent)]">Measurement boundary:</strong>{' '}
              {selection.metric.boundaryDefinition}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2.5 border-b border-[var(--sp-border)] bg-[var(--sp-surface)] px-6 py-3">
            <div className="relative min-w-48 flex-1">
              <MagnifyingGlassIcon
                size={14}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--sp-text-faint)]"
                aria-hidden="true"
              />
              <label htmlFor="drawer-evidence-search" className="sr-only">
                Filter evidence records
              </label>
              <input
                id="drawer-evidence-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  selection.evidenceType === 'pull_requests'
                    ? 'Search PRs…'
                    : 'Search releases…'
                }
                className="min-h-9 w-full rounded-lg border border-[var(--sp-border-control)] bg-[var(--sp-surface)] pr-3 pl-9 text-sm text-[var(--sp-text)] placeholder:text-[var(--sp-text-faint)] focus:border-[var(--sp-accent)]"
              />
            </div>

            {selection.evidenceType === 'pull_requests' ? (
              <>
                <div
                  role="group"
                  aria-label="Filter pull requests"
                  className="sp-segmented max-w-full flex-wrap"
                >
                  {prFilterOptions.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      className="sp-segmented-btn"
                      aria-pressed={prFilterMode === mode.id}
                      onClick={() => setPrFilterMode(mode.id)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="drawer-pr-sort"
                    className="text-xs font-semibold text-[var(--sp-text-muted)]"
                  >
                    Sort
                  </label>
                  <select
                    id="drawer-pr-sort"
                    value={prSortMode}
                    onChange={(e) => {
                      const next = parsePrSortMode(e.target.value);
                      if (next) setPrSortMode(next);
                    }}
                    className="min-h-9 rounded-lg border border-[var(--sp-border-control)] bg-[var(--sp-surface)] px-2.5 text-xs font-semibold text-[var(--sp-text)] focus:border-[var(--sp-accent)]"
                  >
                    <option value="default">Default order</option>
                    <option value="cycle_desc">Slowest cycle</option>
                    <option value="diff_desc">Largest diff</option>
                  </select>
                </div>
              </>
            ) : null}

            <span className="text-xs font-semibold text-[var(--sp-text-muted)] tabular-nums">
              {visibleCount}/{selection.evidenceIds.length} shown
            </span>
          </div>

          <div className="flex-1 overflow-y-auto bg-[var(--sp-canvas)] p-6">
            {selection.evidenceType === 'pull_requests' ? (
              matchedPrs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface)] p-8 text-center">
                  <p className="text-sm font-semibold text-[var(--sp-text)]">
                    No matching pull requests found for this filter.
                  </p>
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Pull request evidence table"
                  className="table-wrapper rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface)]"
                >
                  <table className="responsive-evidence-table text-left text-xs">
                    <caption className="sr-only">
                      Backing GitHub pull requests for {selection.title}
                    </caption>
                    <thead>
                      <tr className="border-b border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-xs text-[var(--sp-text-muted)]">
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Pull Request
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Author
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Cycle
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Sampled Diff &amp; CI
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--sp-border)]">
                      {matchedPrs.map((pr) => {
                        const totalLines = pr.enrichment?.totalLines ?? 0;
                        const addRatio =
                          totalLines > 0
                            ? Math.round(((pr.enrichment?.additions ?? 0) / totalLines) * 100)
                            : 50;
                        const changedFiles = pr.enrichment?.changedFiles ?? 0;
                        const checkRuns = pr.enrichment?.checkRuns ?? [];
                        const showAllRuns = expandedCheckRunPrs.has(pr.number);
                        const displayedRuns = showAllRuns ? checkRuns : checkRuns.slice(0, 10);
                        const selfMerged = resolveSelfMerged(pr);
                        const mergedByLogin = pr.enrichment?.mergedByLogin ?? null;
                        const totalComments = resolveTotalComments(pr);
                        const hasMergerInfo = mergedByLogin !== null || selfMerged !== null;
                        const hasCommentInfo = totalComments !== null;

                        return (
                          <tr
                            key={pr.number}
                            className="align-top transition-colors hover:bg-[var(--sp-surface-muted)]/60"
                          >
                            <th scope="row" className="px-4 py-3.5 font-normal">
                              <div className="flex flex-col gap-1.5">
                                <a
                                  href={pr.htmlUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-8 items-start gap-1.5 py-0.5 text-xs font-semibold text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                                >
                                  <GitPullRequestIcon
                                    size={15}
                                    className="mt-0.5 flex-none text-[var(--sp-accent)]"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    <span className="font-mono text-[var(--sp-text-muted)]">
                                      #{pr.number}:
                                    </span>{' '}
                                    {pr.title}
                                  </span>
                                  <ArrowSquareOutIcon
                                    size={13}
                                    className="mt-0.5 flex-none text-[var(--sp-text-faint)]"
                                    aria-hidden="true"
                                  />
                                </a>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--sp-text-muted)]">
                                  <span>Merged {formatDateShort(pr.mergedAtGh)}</span>
                                  {pr.isRevertHeuristic ? (
                                    <span className="sp-tone-amber inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold">
                                      <ArrowCounterClockwiseIcon
                                        size={12}
                                        className="flex-none"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        Corrective heuristic
                                        {pr.linkedPrNumbers.length > 0
                                          ? ` (links ${pr.linkedPrNumbers.map((n) => `#${n}`).join(', ')})`
                                          : ''}
                                      </span>
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </th>
                            <td data-label="Author" className="px-4 py-3.5 text-[var(--sp-text)]">
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2 py-1 font-mono text-xs font-medium text-[var(--sp-text-silver)]">
                                {pr.isBot ? (
                                  <RobotIcon
                                    size={13}
                                    weight="fill"
                                    className="flex-none text-[var(--sp-amber-fg)]"
                                    aria-hidden="true"
                                  />
                                ) : null}
                                {pr.authorLogin}
                              </span>
                            </td>
                            <td
                              data-label="Cycle"
                              className="px-4 py-3.5 font-mono text-xs font-semibold whitespace-nowrap text-[var(--sp-text)] tabular-nums"
                            >
                              {pr.cycleTimeHours !== null ? `${pr.cycleTimeHours} hrs` : 'n/a'}
                            </td>
                            <td data-label="Sampled Diff & CI" className="px-4 py-3.5">
                              {pr.enrichment ? (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs tabular-nums">
                                    <span className="font-semibold text-[var(--sp-emerald-fg)]">
                                      +{pr.enrichment.additions}
                                    </span>
                                    <span className="font-semibold text-[var(--sp-rose-fg)]">
                                      -{pr.enrichment.deletions}
                                    </span>
                                    <span className="whitespace-nowrap text-[var(--sp-text-muted)]">
                                      ({changedFiles} {changedFiles === 1 ? 'file' : 'files'})
                                    </span>
                                  </div>
                                  <div
                                    className="flex h-1.5 w-24 overflow-hidden rounded-full bg-[var(--sp-rose-fg)]/35"
                                    aria-hidden="true"
                                  >
                                    <div
                                      className="bg-[var(--sp-emerald-fg)]"
                                      style={{ width: `${addRatio}%` }}
                                    />
                                  </div>
                                  <div className="flex items-center gap-1.5 text-xs text-[var(--sp-text-silver)]">
                                    {pr.enrichment.ciStatus === 'pass' ? (
                                      <CheckCircleIcon
                                        size={14}
                                        weight="fill"
                                        className="flex-none text-[var(--sp-emerald-fg)]"
                                        aria-hidden="true"
                                      />
                                    ) : pr.enrichment.ciStatus === 'fail' ? (
                                      <XCircleIcon
                                        size={14}
                                        weight="fill"
                                        className="flex-none text-[var(--sp-rose-fg)]"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <ClockIcon
                                        size={14}
                                        weight="fill"
                                        className="flex-none text-[var(--sp-amber-fg)]"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>
                                      CI:{' '}
                                      <strong className="font-semibold text-[var(--sp-text)]">
                                        {pr.enrichment.ciStatus}
                                      </strong>{' '}
                                      ({pr.enrichment.ciPassedCount}/{pr.enrichment.ciTotalCount}{' '}
                                      checks)
                                    </span>
                                  </div>
                                  {!hasMergerInfo && !hasCommentInfo ? (
                                    <p className="text-[11px] font-medium text-[var(--sp-text-faint)]">
                                      Not captured, re-sync
                                    </p>
                                  ) : (
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                                      {mergedByLogin ? (
                                        <span className="font-mono text-[var(--sp-text-silver)]">
                                          Merged by @{mergedByLogin}
                                        </span>
                                      ) : null}
                                      {selfMerged === true ? (
                                        <span className="sp-tone-amber inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold">
                                          <GitMergeIcon size={11} weight="bold" aria-hidden="true" />
                                          <span>Self-merged</span>
                                        </span>
                                      ) : null}
                                      {!hasMergerInfo ? (
                                        <span className="text-[var(--sp-text-faint)]">
                                          Not captured, re-sync
                                        </span>
                                      ) : null}
                                      {hasCommentInfo ? (
                                        <span className="font-mono text-[var(--sp-text-muted)]">
                                          {totalComments}{' '}
                                          {totalComments === 1 ? 'comment' : 'comments'}
                                        </span>
                                      ) : (
                                        <span className="text-[var(--sp-text-faint)]">
                                          Not captured, re-sync
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {checkRuns.length > 0 ? (
                                    <details className="text-xs">
                                      <summary className="sp-disclosure-summary inline-flex min-h-8 cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-[var(--sp-accent)] hover:text-[var(--sp-text)]">
                                        <CaretRightIcon
                                          size={12}
                                          className="sp-disclosure-caret flex-none"
                                          aria-hidden="true"
                                        />
                                        <span>Check runs ({checkRuns.length})</span>
                                      </summary>
                                      <ul className="mt-1.5 space-y-1 rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] p-2.5">
                                        {displayedRuns.map((run, idx) => (
                                          <li
                                            key={`${run.name}-${idx}`}
                                            className="flex items-center justify-between gap-2"
                                          >
                                            <span className="truncate text-[var(--sp-text-silver)]">
                                              {run.name}
                                            </span>
                                            <span className="rounded-md border border-[var(--sp-border)] bg-[var(--sp-surface)] px-2 py-0.5 font-mono text-xs text-[var(--sp-text-muted)]">
                                              {run.conclusion ?? run.status}
                                            </span>
                                          </li>
                                        ))}
                                      </ul>
                                      {checkRuns.length > 10 ? (
                                        <button
                                          type="button"
                                          onClick={() => toggleAllCheckRuns(pr.number)}
                                          className="mt-1.5 inline-flex min-h-8 items-center text-xs font-semibold text-[var(--sp-accent)] hover:underline"
                                        >
                                          {showAllRuns
                                            ? 'Show fewer check runs'
                                            : `Show all ${checkRuns.length} check runs`}
                                        </button>
                                      ) : null}
                                    </details>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-xs text-[var(--sp-text-faint)]">
                                  Outside latest 15-PR sample
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : matchedReleases.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface)] p-8 text-center">
                <p className="text-sm font-semibold text-[var(--sp-text)]">
                  No matching releases found for this selection.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--sp-border)] rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface)]">
                {matchedReleases.map((rel) => (
                  <article key={rel.githubReleaseId} className="p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={rel.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-8 items-center gap-1.5 font-mono text-sm font-semibold text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                      >
                        <TagIcon
                          size={14}
                          className="flex-none text-[var(--sp-accent)]"
                          aria-hidden="true"
                        />
                        <span>{rel.tagName}</span>
                        <ArrowSquareOutIcon
                          size={12}
                          className="flex-none text-[var(--sp-text-faint)]"
                          aria-hidden="true"
                        />
                      </a>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2 py-0.5 font-mono text-xs text-[var(--sp-text-silver)]">
                          stream: {rel.tagStream}
                        </span>
                        {rel.prerelease ? (
                          <span className="sp-tone-amber rounded-full border px-2 py-0.5 text-xs font-semibold">
                            prerelease
                          </span>
                        ) : null}
                        {rel.annotation ? (
                          <span className="sp-tone-indigo rounded-full border px-2 py-0.5 text-xs font-semibold">
                            {rel.annotation.classification}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <p className="mt-1.5 text-xs text-[var(--sp-text-muted)] tabular-nums">
                      Published {formatDateShort(rel.publishedAtGh)}
                      {rel.intervalDaysFromPrevious !== null
                        ? ` · +${rel.intervalDaysFromPrevious}d since previous in "${rel.tagStream}"`
                        : ' · First release in stream window'}
                    </p>

                    {rel.annotation?.note ? (
                      <p className="mt-2 rounded-lg bg-[var(--sp-surface-muted)] px-3 py-2 text-xs text-[var(--sp-text-silver)]">
                        <strong className="font-semibold text-[var(--sp-text)]">
                          Team annotation:
                        </strong>{' '}
                        {rel.annotation.note}
                      </p>
                    ) : null}

                    {rel.bodyPreview ? (
                      <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-[var(--sp-text-muted)]">
                        {rel.bodyPreview}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
