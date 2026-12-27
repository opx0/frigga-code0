import {
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  CaretRightIcon,
  ChatTeardropTextIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  TagIcon,
  TrashIcon,
  WarningIcon,
  XIcon,
  type Icon,
} from '../icons.ts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiClientError, shipTraceApi } from '../../api/client.ts';
import {
  buildReleaseEvidenceSelection,
  formatDateShort,
  formatDaysAgo,
} from '../../lib/format.ts';
import { useModalDialog } from '../../lib/webPlatform.ts';
import type {
  AnalyticsFilters,
  EvidenceSelection,
  ReleaseClassification,
  ReleaseEvidence,
  RepositoryAnalyticsResult,
} from '../../types/api.ts';
import { PaginationBar } from '../PaginationBar.tsx';
import { ProvenanceBadge } from '../ProvenanceBadge.tsx';
import { ReleaseShockwaveTimeline } from '../ReleaseShockwaveTimeline.tsx';

interface ReleasesTabProps {
  data: RepositoryAnalyticsResult;
  filters: AnalyticsFilters;
  onChangeFilters: (updater: (prev: AnalyticsFilters) => AnalyticsFilters) => void;
  onInspectEvidence: (selection: EvidenceSelection) => void;
}

const PAGE_SIZE = 10;

const CLASSIFICATIONS: ReleaseClassification[] = [
  'Normal',
  'Hotfix',
  'Rollback',
  'Investigation',
];

const CLASSIFICATION_META: Record<ReleaseClassification, { toneClass: string; icon: Icon }> = {
  Normal: { toneClass: 'sp-tone-emerald', icon: CheckCircleIcon },
  Hotfix: { toneClass: 'sp-tone-amber', icon: WarningIcon },
  Rollback: { toneClass: 'sp-tone-rose', icon: ArrowCounterClockwiseIcon },
  Investigation: { toneClass: 'sp-tone-indigo', icon: SlidersHorizontalIcon },
};

export function ReleasesTab({
  data,
  filters,
  onChangeFilters,
  onInspectEvidence,
}: ReleasesTabProps) {
  const queryClient = useQueryClient();
  const [tagFilter, setTagFilter] = useState('');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<'timeline-and-ledger' | 'ledger-only'>(
    'timeline-and-ledger',
  );

  const [drawerRelease, setDrawerRelease] = useState<ReleaseEvidence | null>(null);
  const [classification, setClassification] = useState<ReleaseClassification>('Normal');
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const closeDrawerRef = useRef<HTMLButtonElement | null>(null);
  const drawerTitleId = useId();

  useModalDialog(drawerRef, closeDrawerRef, Boolean(drawerRelease), () =>
    setDrawerRelease(null),
  );

  useEffect(() => {
    setPage(1);
  }, [tagFilter, filters.tagStream, filters.includePrereleases, filters.windowDays]);

  const invalidateAnalytics = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['analytics', data.repository.id] }),
      queryClient.invalidateQueries({ queryKey: ['repositories'] }),
    ]);
  };

  const upsertMutation = useMutation({
    mutationFn: (releaseId: number) =>
      shipTraceApi.upsertReleaseAnnotation(data.repository.id, releaseId, {
        classification,
        note: note.trim(),
      }),
    onSuccess: async () => {
      setDrawerRelease(null);
      setNote('');
      setErrorMsg(null);
      await invalidateAnalytics();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save annotation.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (releaseId: number) =>
      shipTraceApi.deleteReleaseAnnotation(data.repository.id, releaseId),
    onSuccess: async () => {
      setDrawerRelease(null);
      setErrorMsg(null);
      await invalidateAnalytics();
    },
  });

  const openAnnotateDrawer = (rel: ReleaseEvidence) => {
    setDrawerRelease(rel);
    setClassification(rel.annotation?.classification ?? 'Normal');
    setNote(rel.annotation?.note ?? '');
    setErrorMsg(null);
  };

  const filteredReleases = useMemo(() => {
    const q = tagFilter.trim().toLowerCase();
    if (!q) return data.evidence.releases;
    return data.evidence.releases.filter(
      (r) =>
        r.tagName.toLowerCase().includes(q) ||
        r.tagStream.toLowerCase().includes(q) ||
        (r.annotation?.classification.toLowerCase().includes(q) ?? false),
    );
  }, [data.evidence.releases, tagFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredReleases.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageReleases = filteredReleases.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const m = data.metrics;
  const rapidMetric = m.rapidFollowUpReleases;
  const latestRel = data.distributions.latestReleaseSummary;
  const countsByClass = data.distributions.releaseAnnotationCounts;
  const hotfixAndRollbackCount = countsByClass.Hotfix + countsByClass.Rollback;

  return (
    <div className="space-y-4">
      <section aria-label="Stream and cadence controls" className="sp-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[var(--sp-text)]">Streams:</span>
            <div role="group" aria-label="Filter release stream" className="sp-segmented">
              <button
                type="button"
                aria-pressed={filters.tagStream === 'all'}
                onClick={() => onChangeFilters((p) => ({ ...p, tagStream: 'all' }))}
                className="sp-segmented-btn"
              >
                All ({data.availableTagStreams.length})
              </button>
              {data.availableTagStreams.slice(0, 6).map((stream) => (
                <button
                  key={stream}
                  type="button"
                  aria-pressed={filters.tagStream === stream}
                  onClick={() => onChangeFilters((p) => ({ ...p, tagStream: stream }))}
                  className="sp-segmented-btn"
                >
                  {stream}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Release view mode" className="sp-segmented">
              <button
                type="button"
                aria-pressed={viewMode === 'timeline-and-ledger'}
                onClick={() => setViewMode('timeline-and-ledger')}
                className="sp-segmented-btn"
              >
                Timeline &amp; Ledger
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'ledger-only'}
                onClick={() => setViewMode('ledger-only')}
                className="sp-segmented-btn"
              >
                Ledger Only
              </button>
            </div>

            <label
              htmlFor="releases-tab-prereleases"
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 px-3 py-1 text-xs font-semibold text-[var(--sp-text-silver)]"
            >
              <input
                id="releases-tab-prereleases"
                type="checkbox"
                checked={filters.includePrereleases}
                onChange={(e) =>
                  onChangeFilters((p) => ({ ...p, includePrereleases: e.target.checked }))
                }
                className="h-3.5 w-3.5"
              />
              <TagIcon size={12} aria-hidden="true" />
              <span>Include prereleases</span>
            </label>
          </div>
        </div>

        <div className="mt-4 grid gap-px overflow-hidden rounded-xl border border-[var(--sp-border)] bg-[var(--sp-border)] sm:grid-cols-2 xl:grid-cols-4">
          <div className="bg-[var(--sp-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold text-[var(--sp-text-muted)]">
                Median Release Interval
              </span>
              <ProvenanceBadge
                iconOnly
                provenance={m.releaseIntervalDays.provenance}
                dataSource={m.releaseIntervalDays.dataSource}
                boundaryDefinition={m.releaseIntervalDays.boundaryDefinition}
                sampleSize={m.releaseIntervalDays.sampleSize}
              />
            </div>
            <p className="font-display mt-1.5 text-2xl font-extrabold text-[var(--sp-text)] tabular-nums">
              {m.releaseIntervalDays.displayValue}
            </p>
            <p className="mt-1 text-[11px] text-[var(--sp-text-muted)] tabular-nums">
              {latestRel
                ? `Latest ${latestRel.tagName} (${formatDaysAgo(latestRel.daysSinceRelease)})`
                : 'No releases found'}
            </p>
          </div>

          <div className="bg-[var(--sp-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold text-[var(--sp-text-muted)]">
                Rapid Follow-Up Patches (≤24h)
              </span>
              <ProvenanceBadge
                iconOnly
                provenance={rapidMetric.provenance}
                dataSource={rapidMetric.dataSource}
                boundaryDefinition={rapidMetric.boundaryDefinition}
                sampleSize={rapidMetric.sampleSize}
              />
            </div>
            <p className="font-display mt-1.5 text-2xl font-extrabold text-[var(--sp-text)] tabular-nums">
              {rapidMetric.displayValue}
            </p>
            {rapidMetric.evidenceIds.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  onInspectEvidence({
                    title: 'Rapid Follow-Up Releases (≤24h)',
                    subtitle: 'Consecutive releases in the same stream within 24 hours',
                    metric: rapidMetric,
                    evidenceType: 'releases',
                    evidenceIds: rapidMetric.evidenceIds,
                  })
                }
                className="mt-1 text-[11px] font-semibold text-[var(--sp-accent)] hover:underline"
              >
                Inspect {rapidMetric.evidenceIds.length} releases
              </button>
            ) : (
              <p className="mt-1 text-[11px] text-[var(--sp-text-muted)]">Same stream within 24h</p>
            )}
          </div>

          <div className="bg-[var(--sp-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold text-[var(--sp-text-muted)]">
                Revert-Pattern PRs
              </span>
              <ProvenanceBadge
                iconOnly
                provenance={m.revertHeuristicPrs.provenance}
                dataSource={m.revertHeuristicPrs.dataSource}
                boundaryDefinition={m.revertHeuristicPrs.boundaryDefinition}
                sampleSize={m.revertHeuristicPrs.sampleSize}
              />
            </div>
            <p className="font-display mt-1.5 text-2xl font-extrabold text-[var(--sp-text)] tabular-nums">
              {m.revertHeuristicPrs.displayValue}
            </p>
            {m.revertHeuristicPrs.evidenceIds.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  onInspectEvidence({
                    title: m.revertHeuristicPrs.label,
                    subtitle: m.revertHeuristicPrs.provenance,
                    metric: m.revertHeuristicPrs,
                    evidenceType: 'pull_requests',
                    evidenceIds: m.revertHeuristicPrs.evidenceIds,
                  })
                }
                className="mt-1 text-[11px] font-semibold text-[var(--sp-accent)] hover:underline"
              >
                Inspect PRs
              </button>
            ) : (
              <p className="mt-1 text-[11px] text-[var(--sp-text-muted)]">Heuristic title/branch match</p>
            )}
          </div>

          <div className="bg-[var(--sp-surface)] p-4">
            <span className="text-[11.5px] font-semibold text-[var(--sp-text-muted)]">
              Tagged Hotfix / Rollback
            </span>
            <p className="font-display mt-1.5 text-2xl font-extrabold text-[var(--sp-text)] tabular-nums">
              {hotfixAndRollbackCount}
            </p>
            <p className="mt-1 text-[11px] text-[var(--sp-text-muted)] tabular-nums">
              {countsByClass.Hotfix} Hotfix · {countsByClass.Rollback} Rollback ·{' '}
              {countsByClass.Investigation} Investigation
            </p>
          </div>
        </div>
      </section>

      {viewMode === 'timeline-and-ledger' ? (
        <section aria-label="Release shockwave timeline" className="sp-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
                Release Cadence &amp; Shockwave Timeline
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                Chronological stream tracks from oldest to latest. Rapid follow-up patches within
                24 hours and corrective annotations stand out. Select any node to inspect release
                evidence.
              </p>
            </div>
            <ProvenanceBadge
              provenance={rapidMetric.provenance}
              dataSource={rapidMetric.dataSource}
              boundaryDefinition={rapidMetric.boundaryDefinition}
              sampleSize={filteredReleases.length}
              labelContext="Release Shockwave Timeline"
            />
          </div>

          <ReleaseShockwaveTimeline
            releases={filteredReleases}
            tagStreams={data.distributions.tagStreams}
            onSelectRelease={(rel) =>
              onInspectEvidence(buildReleaseEvidenceSelection(rel, m.releaseIntervalDays))
            }
          />
        </section>
      ) : null}

      <section aria-label="Paginated release history" className="sp-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
              Published Releases &amp; Team Annotations
            </h2>
            <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
              {filteredReleases.length} releases in active filter · annotations are saved in your
              workspace across GitHub syncs
            </p>
          </div>

          <div className="relative">
            <MagnifyingGlassIcon
              size={13}
              weight="bold"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--sp-text-faint)]"
              aria-hidden="true"
            />
            <label htmlFor="releases-tab-filter" className="sr-only">
              Filter releases by tag or classification
            </label>
            <input
              id="releases-tab-filter"
              type="search"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              placeholder="Filter tags, stream, note…"
              className="min-h-8 w-52 rounded-full border border-[var(--sp-border-strong)] bg-[var(--sp-surface)] pr-3 pl-8 text-xs text-[var(--sp-text)] placeholder:text-[var(--sp-text-faint)] focus:border-[var(--sp-accent)] focus:outline-none"
            />
          </div>
        </div>

        {pageReleases.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
            No published releases match the active filters.
          </p>
        ) : (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-label="Published releases table"
              className="table-wrapper mt-4 rounded-xl border border-[var(--sp-border)]"
            >
              <table className="responsive-evidence-table text-left text-xs">
                <caption className="sr-only">Paginated releases and annotations</caption>
                <thead>
                  <tr className="border-b border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/70 text-[11px] text-[var(--sp-text-muted)]">
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Tag &amp; Notes
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Stream &amp; Gap
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Publish Date
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Classification
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sp-border)]">
                  {pageReleases.map((rel) => {
                    const meta = rel.annotation
                      ? CLASSIFICATION_META[rel.annotation.classification]
                      : null;
                    const ClassIcon = meta?.icon;

                    return (
                      <tr
                        key={rel.githubReleaseId}
                        className="align-top transition-colors hover:bg-[var(--sp-surface-muted)]/40"
                      >
                        <th scope="row" className="px-4 py-3 font-normal">
                          <a
                            href={rel.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[12px] font-semibold text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                          >
                            <span>{rel.tagName}</span>
                            <ArrowSquareOutIcon size={11} weight="bold" aria-hidden="true" />
                          </a>
                          {rel.hasReleaseNotes && rel.bodyPreview ? (
                            <details className="mt-1.5 text-[11px] text-[var(--sp-text-muted)]">
                              <summary className="sp-disclosure-summary inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--sp-text-silver)] hover:text-[var(--sp-accent)]">
                                <CaretRightIcon
                                  size={10}
                                  weight="bold"
                                  className="sp-disclosure-caret"
                                  aria-hidden="true"
                                />
                                <span>Release notes</span>
                              </summary>
                              <p className="mt-1 max-w-[52ch] whitespace-pre-line rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-2 text-[11px] leading-relaxed">
                                {rel.bodyPreview}
                              </p>
                            </details>
                          ) : null}
                        </th>
                        <td data-label="Stream & Gap" className="px-4 py-3">
                          <span className="rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--sp-text-silver)]">
                            {rel.tagStream}
                          </span>
                          <p className="mt-1 text-[11px] text-[var(--sp-text-muted)] tabular-nums">
                            {rel.intervalDaysFromPrevious !== null
                              ? `+${rel.intervalDaysFromPrevious}d`
                              : 'Baseline'}
                          </p>
                        </td>
                        <td
                          data-label="Publish Date"
                          className="px-4 py-3 font-mono text-[11px] text-[var(--sp-text-muted)] tabular-nums"
                        >
                          {formatDateShort(rel.publishedAtGh)}
                          {rel.prerelease ? ' · pre' : ''}
                        </td>
                        <td data-label="Classification" className="px-4 py-3">
                          {rel.annotation && meta && ClassIcon ? (
                            <div>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${meta.toneClass}`}
                              >
                                <ClassIcon size={11} weight="fill" aria-hidden="true" />
                                <span>{rel.annotation.classification}</span>
                              </span>
                              {rel.annotation.note ? (
                                <p className="mt-1 max-w-[34ch] text-[11px] text-[var(--sp-text-silver)]">
                                  {rel.annotation.note}
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-[11px] text-[var(--sp-text-faint)]">
                              Unannotated
                            </span>
                          )}
                        </td>
                        <td data-label="Action" className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => openAnnotateDrawer(rel)}
                            className="inline-flex min-h-7.5 items-center gap-1 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sp-text-silver)] hover:border-[var(--sp-accent)] hover:text-[var(--sp-accent)]"
                          >
                            <ChatTeardropTextIcon size={12} aria-hidden="true" />
                            <span>{rel.annotation ? 'Edit' : 'Annotate'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar page={safePage} totalPages={totalPages} onPageChange={setPage} />
          </>
        )}
      </section>

      <dialog
        ref={drawerRef}
        aria-labelledby={drawerTitleId}
        closedby="any"
        className="evidence-drawer"
      >
        {drawerRelease ? (
          <form
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              upsertMutation.mutate(drawerRelease.githubReleaseId);
            }}
            className="flex h-full flex-col"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--sp-border)] px-6 py-5">
              <div>
                <span className="rounded-full bg-[var(--sp-indigo-bg)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--sp-indigo-fg)]">
                  Release Annotation
                </span>
                <h2
                  id={drawerTitleId}
                  className="font-display mt-2 text-xl font-extrabold text-[var(--sp-text)]"
                >
                  {drawerRelease.tagName}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                  Stream: <span className="font-mono">{drawerRelease.tagStream}</span> · Published{' '}
                  {formatDateShort(drawerRelease.publishedAtGh)}
                </p>
              </div>
              <button
                ref={closeDrawerRef}
                type="button"
                autoFocus
                onClick={() => drawerRef.current?.close()}
                aria-label="Close annotate drawer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-silver)] hover:text-[var(--sp-text)]"
              >
                <XIcon size={15} weight="bold" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {errorMsg ? (
                <div role="alert" className="sp-tone-rose rounded-xl border px-3.5 py-2.5 text-xs">
                  {errorMsg}
                </div>
              ) : null}

              <fieldset>
                <legend className="text-xs font-semibold text-[var(--sp-text-silver)]">
                  Team Classification
                </legend>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {CLASSIFICATIONS.map((item) => {
                    const selected = classification === item;
                    const ClassIcon = CLASSIFICATION_META[item].icon;
                    return (
                      <label
                        key={item}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                          selected
                            ? 'border-[var(--sp-accent)] bg-[var(--sp-brand-soft)] text-[var(--sp-accent)]'
                            : 'border-[var(--sp-border)] bg-[var(--sp-surface)] text-[var(--sp-text-muted)] hover:border-[var(--sp-border-strong)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="drawerReleaseClassification"
                          value={item}
                          checked={selected}
                          onChange={() => setClassification(item)}
                          className="sr-only"
                        />
                        <ClassIcon size={13} weight={selected ? 'fill' : 'duotone'} aria-hidden="true" />
                        <span>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label
                  htmlFor="drawer-release-note"
                  className="block text-xs font-semibold text-[var(--sp-text-silver)]"
                >
                  Root-Cause or Context Note
                </label>
                <textarea
                  id="drawer-release-note"
                  rows={4}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Document why this release was tagged (e.g. regression fix in Vite build config)."
                  className="sp-input mt-1.5 resize-y"
                />
              </div>

              {drawerRelease.bodyPreview ? (
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 p-3.5 text-xs">
                  <p className="font-semibold text-[var(--sp-text-silver)]">
                    GitHub Release Notes Preview
                  </p>
                  <p className="mt-1.5 whitespace-pre-line text-[var(--sp-text-muted)]">
                    {drawerRelease.bodyPreview}
                  </p>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--sp-border)] px-6 py-4">
              {drawerRelease.annotation ? (
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(drawerRelease.githubReleaseId)}
                  className="sp-btn sp-btn-danger"
                >
                  <TrashIcon size={13} aria-hidden="true" />
                  <span>Clear Annotation</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => drawerRef.current?.close()}
                  className="sp-btn sp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={upsertMutation.isPending}
                  className="sp-btn sp-btn-primary"
                >
                  {upsertMutation.isPending ? 'Saving…' : 'Save Annotation'}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}
