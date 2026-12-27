import {
  ClockCounterClockwiseIcon,
  CopyIcon,
  DownloadSimpleIcon,
  FileTextIcon,
} from '../icons.ts';
import { useEffect, useRef, useState } from 'react';
import {
  buildRepoDossierMarkdown,
  downloadRepoDossierJson,
  downloadRepoDossierMarkdown,
} from '../../lib/dossierExport.ts';
import { formatDelta } from '../../lib/format.ts';
import type { RepositoryAnalyticsResult } from '../../types/api.ts';
import { ObjectivesPanel } from '../ObjectivesPanel.tsx';

interface GovernanceTabProps {
  data: RepositoryAnalyticsResult;
}

export function GovernanceTab({ data }: GovernanceTabProps) {
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const snapshots = data.syncSnapshots;
  const markdownDossier = buildRepoDossierMarkdown(data);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyMarkdown = async () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    try {
      await navigator.clipboard.writeText(markdownDossier);
      setCopyNotice('Copied Markdown dossier to clipboard.');
    } catch {
      setCopyNotice('Clipboard unavailable. Use Download Markdown instead.');
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyNotice(null);
      copyTimerRef.current = null;
    }, 2500);
  };

  return (
    <div className="space-y-4">
      <ObjectivesPanel repositoryId={data.repository.id} objectives={data.objectives} />

      <section aria-label="Sync history and drift deltas" className="sp-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-[var(--sp-surface-muted)] text-[var(--sp-accent)]"
            >
              <ClockCounterClockwiseIcon size={18} weight="duotone" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-[var(--sp-text)]">
                Sync History &amp; Drift Deltas
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                Append-only snapshot log tracking 90-day baseline metrics across syncs.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[var(--sp-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--sp-text-silver)] tabular-nums">
            {snapshots.length} snapshot{snapshots.length === 1 ? '' : 's'}
          </span>
        </div>

        {snapshots.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-5 text-xs text-[var(--sp-text-muted)]">
            No sync snapshots recorded yet. Run Sync from the header to append the first baseline
            entry.
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Sync snapshot history table"
            className="table-wrapper mt-4 rounded-xl border border-[var(--sp-border)]"
          >
            <table className="responsive-evidence-table text-left text-xs">
              <caption className="sr-only">Append-only sync snapshots and drift deltas</caption>
              <thead>
                <tr className="border-b border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/70 text-[11px] text-[var(--sp-text-muted)]">
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Captured
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Cycle Time (p50 / p90)
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    PR Size
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    CI Pass
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Release Gap
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Notes
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sp-border)]">
                {snapshots.map((snap, idx) => {
                  const prev = snapshots[idx + 1] ?? null;
                  const cycleDelta = formatDelta(
                    snap.medianCycleTimeHours,
                    prev?.medianCycleTimeHours ?? null,
                    'h',
                    true,
                  );
                  const sizeDelta = formatDelta(
                    snap.medianPrSizeLines,
                    prev?.medianPrSizeLines ?? null,
                    'L',
                    true,
                  );
                  const ciDelta = formatDelta(
                    snap.ciPassRatePct,
                    prev?.ciPassRatePct ?? null,
                    '%',
                    false,
                  );

                  return (
                    <tr key={snap.id} className="hover:bg-[var(--sp-surface-muted)]/40">
                      <th scope="row" className="px-4 py-3 font-normal tabular-nums">
                        <span className="font-mono text-[11.5px] font-semibold text-[var(--sp-text)]">
                          {new Date(snap.capturedAt).toLocaleString()}
                        </span>
                        <span className="mt-0.5 block text-[10.5px] text-[var(--sp-text-muted)]">
                          {snap.syncStatus} · {snap.mergedPrsCount} PRs
                        </span>
                      </th>
                      <td data-label="Cycle Time" className="px-4 py-3 font-mono tabular-nums">
                        <span className="font-semibold text-[var(--sp-text)]">
                          {snap.medianCycleTimeHours !== null
                            ? `${snap.medianCycleTimeHours}h`
                            : 'n/a'}
                        </span>
                        {snap.p90CycleTimeHours !== null ? (
                          <span className="text-[var(--sp-text-muted)]">
                            {' '}
                            / {snap.p90CycleTimeHours}h
                          </span>
                        ) : null}
                        {cycleDelta ? (
                          <span className={`ml-1.5 text-[10.5px] font-bold ${cycleDelta.tone}`}>
                            ({cycleDelta.label})
                          </span>
                        ) : null}
                      </td>
                      <td data-label="PR Size" className="px-4 py-3 font-mono tabular-nums">
                        <span>
                          {snap.medianPrSizeLines !== null
                            ? `${snap.medianPrSizeLines} lines`
                            : 'n/a'}
                        </span>
                        {sizeDelta ? (
                          <span className={`ml-1.5 text-[10.5px] font-bold ${sizeDelta.tone}`}>
                            ({sizeDelta.label})
                          </span>
                        ) : null}
                      </td>
                      <td data-label="CI Pass" className="px-4 py-3 font-mono tabular-nums">
                        <span>
                          {snap.ciPassRatePct !== null ? `${snap.ciPassRatePct}%` : 'n/a'}
                        </span>
                        {ciDelta ? (
                          <span className={`ml-1.5 text-[10.5px] font-bold ${ciDelta.tone}`}>
                            ({ciDelta.label})
                          </span>
                        ) : null}
                      </td>
                      <td data-label="Release Gap" className="px-4 py-3 font-mono tabular-nums">
                        {snap.releaseIntervalDays !== null ? `${snap.releaseIntervalDays}d` : 'n/a'}
                      </td>
                      <td data-label="Notes" className="px-4 py-3 text-[11px] text-[var(--sp-text-muted)]">
                        {snap.note ?? 'n/a'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Exportable repository dossier" className="sp-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-[var(--sp-brand-soft)] text-[var(--sp-accent)]"
            >
              <FileTextIcon size={18} weight="duotone" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-[var(--sp-text)]">
                Exportable Repository Dossier
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                One-click summary combining profile context, provenanced metrics, objective
                compliance, and team release annotations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleCopyMarkdown} className="sp-btn sp-btn-secondary">
              <CopyIcon size={13} aria-hidden="true" />
              <span>Copy Markdown</span>
            </button>
            <button
              type="button"
              onClick={() => downloadRepoDossierMarkdown(data)}
              className="sp-btn sp-btn-primary"
            >
              <DownloadSimpleIcon size={13} weight="bold" aria-hidden="true" />
              <span>Download .md</span>
            </button>
            <button
              type="button"
              onClick={() => downloadRepoDossierJson(data)}
              className="sp-btn sp-btn-secondary"
            >
              <DownloadSimpleIcon size={13} aria-hidden="true" />
              <span>Download .json</span>
            </button>
          </div>
        </div>

        {copyNotice ? (
          <p role="status" className="mt-2 text-xs font-semibold text-[var(--sp-accent)]">
            {copyNotice}
          </p>
        ) : null}

        <pre className="mt-4 max-h-72 overflow-auto rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 p-4 font-mono text-[11px] leading-relaxed text-[var(--sp-text-silver)]">
          {markdownDossier}
        </pre>
      </section>
    </div>
  );
}
