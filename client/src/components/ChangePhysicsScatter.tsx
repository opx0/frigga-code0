import {
  ArrowCounterClockwiseIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  ClockIcon,
  XCircleIcon,
} from './icons.ts';
import { useMemo, useState } from 'react';
import type { EnrichedPrEvidence } from '../types/api.ts';

interface ChangePhysicsScatterProps {
  pullRequests: EnrichedPrEvidence[];
  onSelectPr: (pr: EnrichedPrEvidence) => void;
  heightClass?: string;
}

type EnrichedMergedPr = EnrichedPrEvidence & {
  enrichment: NonNullable<EnrichedPrEvidence['enrichment']>;
  cycleTimeHours: number;
};

const SPLIT_LINES = 200;
const SPLIT_HOURS = 24;

const X_TICKS = [
  { value: 1, label: '1' },
  { value: 10, label: '10' },
  { value: 50, label: '50' },
  { value: 200, label: '200' },
  { value: 1000, label: '1k+' },
] as const;

const Y_TICKS = [
  { value: 0.2, label: '0.2h' },
  { value: 2, label: '2h' },
  { value: 24, label: '24h' },
  { value: 168, label: '7d+' },
] as const;

export function ChangePhysicsScatter({
  pullRequests,
  onSelectPr,
  heightClass = 'h-64',
}: ChangePhysicsScatterProps) {
  const points = useMemo<EnrichedMergedPr[]>(
    () =>
      pullRequests.filter(
        (pr): pr is EnrichedMergedPr => pr.enrichment !== null && pr.cycleTimeHours !== null,
      ),
    [pullRequests],
  );

  const [hoveredPrNumber, setHoveredPrNumber] = useState<number | null>(null);

  const defaultPr = useMemo<EnrichedMergedPr | null>(() => {
    if (points.length === 0) return null;
    return (
      [...points].sort((a, b) => b.enrichment.totalLines - a.enrichment.totalLines)[0] ??
      points[0] ??
      null
    );
  }, [points]);

  const activePr = useMemo<EnrichedMergedPr | null>(() => {
    if (points.length === 0) return null;
    if (hoveredPrNumber !== null) {
      const match = points.find((p) => p.number === hoveredPrNumber);
      if (match) return match;
    }
    return defaultPr;
  }, [points, hoveredPrNumber, defaultPr]);

  const geometry = useMemo(() => {
    const maxLines = Math.max(1000, ...points.map((p) => p.enrichment.totalLines));
    const maxHours = Math.max(168, ...points.map((p) => p.cycleTimeHours));
    const minLogX = 0; // log10(1)
    const maxLogX = Math.log10(maxLines);
    const minLogY = -1; // log10(0.1)
    const maxLogY = Math.log10(maxHours);

    const toXPct = (lines: number): number => {
      const clamped = Math.min(maxLines, Math.max(1, lines));
      const ratio = (Math.log10(clamped) - minLogX) / (maxLogX - minLogX);
      return Number((4 + ratio * 92).toFixed(2));
    };

    const toBottomPct = (hours: number): number => {
      const clamped = Math.min(maxHours, Math.max(0.1, hours));
      const ratio = (Math.log10(clamped) - minLogY) / (maxLogY - minLogY);
      return Number((6 + ratio * 88).toFixed(2));
    };

    let smallFast = 0;
    let largeFast = 0;
    let smallQueued = 0;
    let largeExtended = 0;

    for (const pr of points) {
      const small = pr.enrichment.totalLines <= SPLIT_LINES;
      const fast = pr.cycleTimeHours <= SPLIT_HOURS;
      if (small && fast) smallFast += 1;
      else if (!small && fast) largeFast += 1;
      else if (small && !fast) smallQueued += 1;
      else largeExtended += 1;
    }

    return {
      toXPct,
      toBottomPct,
      splitXPct: toXPct(SPLIT_LINES),
      splitBottomPct: toBottomPct(SPLIT_HOURS),
      quadrants: { smallFast, largeFast, smallQueued, largeExtended },
    };
  }, [points]);

  if (points.length === 0) {
    return (
      <p className="mt-4 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs font-medium text-[var(--sp-text-muted)]">
        No enriched merged PRs in the selected window.
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--sp-text-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-[var(--sp-accent)]"
            />
            <span>CI pass</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-[var(--sp-rose-fg)]"
            />
            <span>CI fail</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-[var(--sp-text-muted)]"
            />
            <span>Other / pending</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-[var(--sp-surface)] ring-2 ring-[var(--sp-amber-fg)]"
            />
            <span>Revert heuristic</span>
          </span>
        </div>
        <span className="font-mono text-[10.5px] tabular-nums">
          n = {points.length} sampled merged PRs · splits: 200 lines / 24h
        </span>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="relative min-w-[22rem] pl-11 pb-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-6 left-0 w-10 font-mono text-[10.5px] text-[var(--sp-text-faint)] tabular-nums"
        >
          {Y_TICKS.map((tick) => {
            const bottomPct = geometry.toBottomPct(tick.value);
            const isSplit = tick.value === SPLIT_HOURS;
            return (
              <span
                key={tick.label}
                style={{ bottom: `${bottomPct}%` }}
                className={`absolute right-1.5 translate-y-1/2 ${
                  isSplit ? 'font-bold text-[var(--sp-text-silver)]' : ''
                }`}
              >
                {tick.label}
              </span>
            );
          })}
        </div>

        <div
          className={`relative w-full rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/35 ${heightClass}`}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden rounded-xl"
          >
            <rect
              x="0"
              y={100 - geometry.splitBottomPct}
              width={geometry.splitXPct}
              height={geometry.splitBottomPct}
              fill="var(--sp-emerald-bg)"
              fillOpacity="0.35"
            />
            <rect
              x={geometry.splitXPct}
              y="0"
              width={100 - geometry.splitXPct}
              height={100 - geometry.splitBottomPct}
              fill="var(--sp-rose-bg)"
              fillOpacity="0.28"
            />

            {X_TICKS.map((tick) => {
              const x = geometry.toXPct(tick.value);
              if (tick.value === SPLIT_LINES) return null;
              return (
                <line
                  key={tick.label}
                  x1={x}
                  y1="0"
                  x2={x}
                  y2="100"
                  stroke="var(--sp-border-rule)"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}

            {Y_TICKS.map((tick) => {
              const y = 100 - geometry.toBottomPct(tick.value);
              if (tick.value === SPLIT_HOURS) return null;
              return (
                <line
                  key={tick.label}
                  x1="0"
                  y1={y}
                  x2="100"
                  y2={y}
                  stroke="var(--sp-border-rule)"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}

            <line
              x1={geometry.splitXPct}
              y1="0"
              x2={geometry.splitXPct}
              y2="100"
              stroke="var(--sp-border-strong)"
              strokeWidth="1.25"
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1="0"
              y1={100 - geometry.splitBottomPct}
              x2="100"
              y2={100 - geometry.splitBottomPct}
              stroke="var(--sp-border-strong)"
              strokeWidth="1.25"
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-2.5 inline-flex items-center gap-1.5 rounded-md border border-[var(--sp-border)] bg-[var(--sp-surface)]/90 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--sp-text-silver)] tabular-nums"
          >
            <span>Small &amp; Queued</span>
            <span className="font-mono text-[var(--sp-text-muted)]">
              {geometry.quadrants.smallQueued}
            </span>
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2 right-2.5 inline-flex items-center gap-1.5 rounded-md border border-[var(--sp-rose-border)] bg-[var(--sp-rose-bg)]/85 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--sp-rose-fg)] tabular-nums"
          >
            <span>Large &amp; Extended</span>
            <span className="font-mono">{geometry.quadrants.largeExtended}</span>
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2 left-2.5 inline-flex items-center gap-1.5 rounded-md border border-[var(--sp-emerald-border)] bg-[var(--sp-emerald-bg)]/90 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--sp-emerald-fg)] tabular-nums"
          >
            <span>Small &amp; Fast</span>
            <span className="font-mono">{geometry.quadrants.smallFast}</span>
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 bottom-2 inline-flex items-center gap-1.5 rounded-md border border-[var(--sp-border)] bg-[var(--sp-surface)]/90 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--sp-text-silver)] tabular-nums"
          >
            <span>Large &amp; Fast</span>
            <span className="font-mono text-[var(--sp-text-muted)]">
              {geometry.quadrants.largeFast}
            </span>
          </div>

          {points.map((pr) => {
            const leftPct = geometry.toXPct(pr.enrichment.totalLines);
            const bottomPct = geometry.toBottomPct(pr.cycleTimeHours);
            const isSelected = activePr?.number === pr.number;
            const dotTone =
              pr.enrichment.ciStatus === 'pass'
                ? 'bg-[var(--sp-accent)]'
                : pr.enrichment.ciStatus === 'fail'
                  ? 'bg-[var(--sp-rose-fg)]'
                  : 'bg-[var(--sp-text-muted)]';

            return (
              <button
                key={pr.number}
                type="button"
                style={{ left: `${leftPct}%`, bottom: `${bottomPct}%` }}
                onMouseEnter={() => setHoveredPrNumber(pr.number)}
                onFocus={() => setHoveredPrNumber(pr.number)}
                onClick={() => onSelectPr(pr)}
                aria-label={`PR #${pr.number}: ${pr.title}, ${pr.enrichment.totalLines} lines changed, ${pr.cycleTimeHours}h cycle, CI ${pr.enrichment.ciStatus}${pr.isRevertHeuristic ? ', revert heuristic' : ''}`}
                className={`group absolute flex min-h-6 min-w-6 -translate-x-1/2 translate-y-1/2 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sp-accent)] ${
                  isSelected ? 'z-20' : 'z-10'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`rounded-full border-[1.5px] border-[var(--sp-surface)] transition-transform ${dotTone} ${
                    isSelected ? 'h-3.5 w-3.5 scale-110' : 'h-2.5 w-2.5 group-hover:scale-125'
                  } ${
                    pr.isRevertHeuristic
                      ? 'ring-2 ring-[var(--sp-amber-fg)] ring-offset-1 ring-offset-[var(--sp-surface)]'
                      : isSelected
                        ? 'ring-2 ring-[var(--sp-accent)]/35'
                        : ''
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 left-11 h-5 font-mono text-[10.5px] text-[var(--sp-text-faint)] tabular-nums"
        >
          {X_TICKS.map((tick) => {
            const leftPct = geometry.toXPct(tick.value);
            const isSplit = tick.value === SPLIT_LINES;
            return (
              <span
                key={tick.label}
                style={{ left: `${leftPct}%` }}
                className={`absolute top-1 -translate-x-1/2 ${
                  isSplit ? 'font-bold text-[var(--sp-text-silver)]' : ''
                }`}
              >
                {tick.label}
              </span>
            );
          })}
          <span className="absolute top-1 right-0 text-[10px] text-[var(--sp-text-muted)]">
            lines
          </span>
        </div>
        </div>
      </div>

      {activePr ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 px-3.5 py-2 font-mono text-xs tabular-nums">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-[var(--sp-text)]">#{activePr.number}</span>
            <span aria-hidden="true" className="text-[var(--sp-text-faint)]">
              ·
            </span>
            <span className="max-w-[34ch] truncate font-sans font-semibold text-[var(--sp-text)]">
              {activePr.title}
            </span>
            <span aria-hidden="true" className="text-[var(--sp-text-faint)]">
              ·
            </span>
            <span>
              <span className="font-semibold text-[var(--sp-emerald-fg)]">
                +{activePr.enrichment.additions}
              </span>
              <span className="text-[var(--sp-text-faint)]">/</span>
              <span className="font-semibold text-[var(--sp-rose-fg)]">
                -{activePr.enrichment.deletions}
              </span>{' '}
              <span className="text-[var(--sp-text-muted)]">
                ({activePr.enrichment.changedFiles}{' '}
                {activePr.enrichment.changedFiles === 1 ? 'file' : 'files'})
              </span>
            </span>
            <span aria-hidden="true" className="text-[var(--sp-text-faint)]">
              ·
            </span>
            <span className="font-semibold text-[var(--sp-text-silver)]">
              {activePr.cycleTimeHours}h cycle
            </span>
            <span aria-hidden="true" className="text-[var(--sp-text-faint)]">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--sp-text-silver)]">
              {activePr.enrichment.ciStatus === 'pass' ? (
                <CheckCircleIcon
                  size={12}
                  weight="fill"
                  className="text-[var(--sp-emerald-fg)]"
                  aria-hidden="true"
                />
              ) : activePr.enrichment.ciStatus === 'fail' ? (
                <XCircleIcon
                  size={12}
                  weight="fill"
                  className="text-[var(--sp-rose-fg)]"
                  aria-hidden="true"
                />
              ) : (
                <ClockIcon
                  size={12}
                  weight="fill"
                  className="text-[var(--sp-amber-fg)]"
                  aria-hidden="true"
                />
              )}
              <span>CI {activePr.enrichment.ciStatus}</span>
            </span>
            {activePr.isRevertHeuristic ? (
              <span className="sp-tone-amber inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-sans text-[10.5px] font-semibold">
                <ArrowCounterClockwiseIcon size={10} aria-hidden="true" />
                <span>Revert</span>
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onSelectPr(activePr)}
            className="inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[var(--sp-accent-soft)] px-2.5 py-1 font-sans text-[11px] font-semibold text-[var(--sp-accent)] transition-colors hover:bg-[var(--sp-brand)] hover:text-[var(--sp-brand-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sp-accent)]"
          >
            <span>Open Evidence</span>
            <ArrowUpRightIcon size={11} weight="bold" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
