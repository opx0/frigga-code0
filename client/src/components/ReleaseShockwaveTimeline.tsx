import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  SlidersHorizontalIcon,
  TagIcon,
  WarningIcon,
} from './icons.ts';
import { useMemo } from 'react';
import { formatDateShort } from '../lib/format.ts';
import type { ReleaseEvidence, RepositoryAnalyticsResult } from '../types/api.ts';

interface ReleaseShockwaveTimelineProps {
  releases: ReleaseEvidence[];
  tagStreams: RepositoryAnalyticsResult['distributions']['tagStreams'];
  onSelectRelease: (release: ReleaseEvidence) => void;
}

interface StreamTrack {
  stream: string;
  medianIntervalDays: number | null;
  totalInFilter: number;
  shockwaveCount: number;
  nodes: ReleaseEvidence[];
}

function isShockwaveRelease(rel: ReleaseEvidence): boolean {
  if (rel.isRapidFollowUp) return true;
  if (rel.intervalHoursFromPrevious != null && rel.intervalHoursFromPrevious <= 24) return true;
  if (rel.intervalDaysFromPrevious != null && rel.intervalDaysFromPrevious <= 1) return true;
  return false;
}

function formatCadenceBadge(rel: ReleaseEvidence, isShockwave: boolean): string {
  if (
    rel.intervalHoursFromPrevious != null &&
    (isShockwave || rel.intervalHoursFromPrevious <= 48)
  ) {
    return `+${rel.intervalHoursFromPrevious}h`;
  }
  if (rel.intervalDaysFromPrevious != null) {
    return `+${rel.intervalDaysFromPrevious}d`;
  }
  return 'baseline';
}

export function ReleaseShockwaveTimeline({
  releases,
  tagStreams,
  onSelectRelease,
}: ReleaseShockwaveTimelineProps) {
  const tracks = useMemo<StreamTrack[]>(() => {
    if (releases.length === 0) return [];
    const byStream = new Map<string, ReleaseEvidence[]>();
    for (const rel of releases) {
      const bucket = byStream.get(rel.tagStream);
      if (bucket) bucket.push(rel);
      else byStream.set(rel.tagStream, [rel]);
    }

    const streamSummaryMap = new Map(tagStreams.map((s) => [s.stream, s]));

    return [...byStream.entries()]
      .sort((a, b) => {
        if (b[1].length !== a[1].length) return b[1].length - a[1].length;
        const latestA = Math.max(...a[1].map((r) => new Date(r.publishedAtGh).getTime()));
        const latestB = Math.max(...b[1].map((r) => new Date(r.publishedAtGh).getTime()));
        return latestB - latestA;
      })
      .slice(0, 4)
      .map(([stream, streamRels]) => {
        const chronological = [...streamRels]
          .sort(
            (a, b) =>
              new Date(a.publishedAtGh).getTime() - new Date(b.publishedAtGh).getTime(),
          )
          .slice(-12);

        const shockwaveCount = chronological.filter(
          (r) =>
            isShockwaveRelease(r) ||
            r.annotation?.classification === 'Hotfix' ||
            r.annotation?.classification === 'Rollback',
        ).length;

        return {
          stream,
          medianIntervalDays: streamSummaryMap.get(stream)?.medianIntervalDays ?? null,
          totalInFilter: streamRels.length,
          shockwaveCount,
          nodes: chronological,
        };
      });
  }, [releases, tagStreams]);

  if (tracks.length === 0) {
    return (
      <p className="mt-3 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
        No published releases match the active filters.
      </p>
    );
  }

  return (
    <div className="mt-4 divide-y divide-[var(--sp-border-rule)] rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/25">
      {tracks.map((track) => (
        <div
          key={track.stream}
          className="grid gap-3 p-3.5 lg:grid-cols-[12.5rem_1fr] lg:items-center"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <TagIcon size={12} className="flex-none text-[var(--sp-accent)]" aria-hidden="true" />
              <span className="truncate font-mono text-xs font-bold text-[var(--sp-text)]">
                {track.stream}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--sp-text-muted)] tabular-nums">
              {track.medianIntervalDays !== null
                ? `Median ${track.medianIntervalDays}d cadence`
                : `${track.totalInFilter} ${track.totalInFilter === 1 ? 'release' : 'releases'}`}
              {track.shockwaveCount > 0 ? (
                <span className="ml-1.5 font-semibold text-[var(--sp-amber-fg)]">
                  · {track.shockwaveCount} shockwave
                </span>
              ) : null}
            </p>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="relative inline-flex min-w-full items-center gap-2.5 px-1 py-1">
              {track.nodes.length > 1 ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-4 left-4 h-px bg-[var(--sp-border-strong)]"
                />
              ) : null}

              {track.nodes.map((rel) => {
                const shockwave = isShockwaveRelease(rel);
                const annClass = rel.annotation?.classification ?? null;
                const isRollback = annClass === 'Rollback';
                const isHotfix = annClass === 'Hotfix';
                const isInvestigation = annClass === 'Investigation';
                const isNormal = annClass === 'Normal';
                const cadenceText = formatCadenceBadge(rel, shockwave);

                const cardTone = isRollback
                  ? 'sp-tone-rose'
                  : isHotfix || shockwave
                    ? 'sp-tone-amber'
                    : isInvestigation
                      ? 'sp-tone-indigo'
                      : isNormal
                        ? 'sp-tone-emerald'
                        : 'border-[var(--sp-border-control)] bg-[var(--sp-surface)] text-[var(--sp-text)] hover:border-[var(--sp-accent)]';

                return (
                  <button
                    key={rel.githubReleaseId}
                    type="button"
                    onClick={() => onSelectRelease(rel)}
                    aria-label={`Release ${rel.tagName} (${rel.tagStream}), published ${formatDateShort(rel.publishedAtGh)}, ${cadenceText}${annClass ? `, ${annClass}` : shockwave ? ', rapid follow-up' : ''}`}
                    className={`relative z-10 flex min-h-6 min-w-6 shrink-0 cursor-pointer flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sp-accent)] ${cardTone}`}
                  >
                    <div className="flex items-center gap-1.5">
                      {isRollback ? (
                        <ArrowCounterClockwiseIcon
                          size={11}
                          weight="bold"
                          className="flex-none"
                          aria-hidden="true"
                        />
                      ) : isHotfix || shockwave ? (
                        <WarningIcon
                          size={11}
                          weight="fill"
                          className="flex-none"
                          aria-hidden="true"
                        />
                      ) : isInvestigation ? (
                        <SlidersHorizontalIcon
                          size={11}
                          weight="bold"
                          className="flex-none"
                          aria-hidden="true"
                        />
                      ) : isNormal ? (
                        <CheckCircleIcon
                          size={11}
                          weight="fill"
                          className="flex-none"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="font-mono text-[11.5px] font-bold">{rel.tagName}</span>
                    </div>

                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] opacity-85 tabular-nums">
                      <span>{cadenceText}</span>
                      {annClass ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans font-semibold">{annClass}</span>
                        </>
                      ) : shockwave ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans font-semibold">≤24h</span>
                        </>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
