import { useId } from 'react';
import type { VelocityTimelinePoint } from '../types/api.ts';

interface CalendarSlot {
  weekStart: string;
  mergedCount: number;
  medianCycleTimeHours: number | null;
  prNumbers: number[];
  revertCount: number;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildCalendarSlots(
  timeline: VelocityTimelinePoint[],
  slotsCount: number,
  revertPrSet: Set<number>,
): CalendarSlot[] {
  if (timeline.length === 0) return [];
  const byWeek = new Map(timeline.map((p) => [p.weekStart, p]));
  const lastWeek = timeline[timeline.length - 1]!.weekStart;

  const slots: CalendarSlot[] = [];
  for (let i = slotsCount - 1; i >= 0; i--) {
    const wk = addDaysIso(lastWeek, -i * 7);
    const hit = byWeek.get(wk);
    const prNumbers = hit?.prNumbers ?? [];
    slots.push({
      weekStart: wk,
      mergedCount: hit?.mergedCount ?? 0,
      medianCycleTimeHours: hit?.medianCycleTimeHours ?? null,
      prNumbers,
      revertCount: prNumbers.filter((n) => revertPrSet.has(n)).length,
    });
  }
  return slots;
}

interface WorkspaceVelocityChartProps {
  timeline: VelocityTimelinePoint[];
  revertPrSet: Set<number>;
  onSelectWeek: (slot: CalendarSlot) => void;
}

export function WorkspaceVelocityChart({
  timeline,
  revertPrSet,
  onSelectWeek,
}: WorkspaceVelocityChartProps) {
  const gradientId = useId();

  if (timeline.length === 0) {
    return (
      <p className="mt-4 rounded-lg border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)] px-4 py-5 text-center text-xs font-medium text-[var(--sp-text-muted)]">
        No merged PRs in the selected window.
      </p>
    );
  }

  if (timeline.length < 3) {
    const maxCount = Math.max(1, ...timeline.map((p) => p.mergedCount));
    return (
      <div className="mt-4 space-y-3">
        <p className="text-xs font-medium text-[var(--sp-text-muted)]">
          Activity falls across {timeline.length} active ISO week
          {timeline.length === 1 ? '' : 's'} in this window. Select a week to inspect backing PRs.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {timeline.map((point) => {
            const revertCount = point.prNumbers.filter((n) => revertPrSet.has(n)).length;
            const fillPct = Math.max(10, Math.round((point.mergedCount / maxCount) * 100));
            return (
              <button
                key={point.weekStart}
                type="button"
                onClick={() =>
                  onSelectWeek({
                    weekStart: point.weekStart,
                    mergedCount: point.mergedCount,
                    medianCycleTimeHours: point.medianCycleTimeHours,
                    prNumbers: point.prNumbers,
                    revertCount,
                  })
                }
                aria-label={`Week of ${point.weekStart}: ${point.mergedCount} merged PRs, ${revertCount} corrective heuristics, median cycle ${point.medianCycleTimeHours ?? 'n/a'} hours`}
                className="relative min-h-14 overflow-hidden rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-4 py-3 text-left transition-colors hover:border-[var(--sp-accent)]"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--sp-bar-soft)]"
                  style={{ width: `${fillPct}%` }}
                />
                <div className="relative flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--sp-text-silver)]">
                    Week of {point.weekStart}
                  </span>
                  <span className="font-display text-base font-bold text-[var(--sp-text)] tabular-nums">
                    {point.mergedCount} PRs
                  </span>
                </div>
                <div className="relative mt-1 flex items-center gap-3 text-xs text-[var(--sp-text-muted)] tabular-nums">
                  <span>
                    Median cycle:{' '}
                    <strong className="font-semibold text-[var(--sp-text)]">
                      {point.medianCycleTimeHours !== null ? `${point.medianCycleTimeHours}h` : 'n/a'}
                    </strong>
                  </span>
                  {revertCount > 0 ? (
                    <span className="sp-tone-amber rounded-full border px-2 py-0.5 text-xs font-semibold">
                      {revertCount} corrective
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const slotCount = Math.min(12, Math.max(timeline.length, 6));
  const slots = buildCalendarSlots(timeline, slotCount, revertPrSet);
  const maxCount = Math.max(1, ...slots.map((s) => s.mergedCount));
  const midCount = Math.round(maxCount / 2);
  const svgW = 600;
  const svgH = 140;
  const padTop = 8;
  const padBot = 4;
  const usableH = svgH - padTop - padBot;

  const coords = slots.map((slot, idx) => {
    const xRatio = (idx + 0.5) / slots.length;
    const yRatio = (slot.mergedCount / maxCount) * (usableH / svgH);
    const x = Number((xRatio * svgW).toFixed(1));
    const y = Number((svgH - padBot - (slot.mergedCount / maxCount) * usableH).toFixed(1));
    const bottomPct = Number((((padBot / svgH) + yRatio) * 100).toFixed(2));
    const leftPct = Number((xRatio * 100).toFixed(2));
    return { x, y, leftPct, bottomPct, slot };
  });

  const linePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const firstX = coords[0]!.x;
  const lastX = coords[coords.length - 1]!.x;
  const baseY = svgH - padBot;
  const areaPath = `M ${firstX},${baseY} L ${coords.map((c) => `${c.x},${c.y}`).join(' L ')} L ${lastX},${baseY} Z`;

  return (
    <div className="mt-4 overflow-x-auto border-t border-[var(--sp-border)] pt-4">
      <p className="mb-3 text-xs font-medium text-[var(--sp-text-muted)]">
        {slots.length}-week ISO calendar window · select any week column to inspect backing PRs
      </p>

      <div style={{ minWidth: slots.length > 6 ? '38rem' : '24rem' }}>
        <div className="relative h-40 w-full">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1 bottom-1 flex flex-col justify-between font-mono text-xs text-[var(--sp-text-faint)]"
          >
            <div className="flex items-center gap-3">
              <span className="w-8 text-right tabular-nums">{maxCount}</span>
              <div className="flex-1 border-t border-[var(--sp-border)]" />
            </div>
            <div className="flex items-center gap-3">
              <span className="w-8 text-right tabular-nums">{midCount}</span>
              <div className="flex-1 border-t border-dashed border-[var(--sp-border)]" />
            </div>
            <div className="flex items-center gap-3">
              <span className="w-8 text-right tabular-nums">0</span>
              <div className="flex-1 border-t border-[var(--sp-border-strong)]" />
            </div>
          </div>

          <div className="absolute inset-y-2 right-0 left-11">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              className="h-full w-full overflow-visible"
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sp-chart-stroke)" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="var(--sp-chart-stroke)" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d={areaPath} fill={`url(#${gradientId})`} />
              <polyline
                fill="none"
                stroke="var(--sp-chart-stroke)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={linePoints}
              />
            </svg>

            {coords.map(({ leftPct, bottomPct, slot }) =>
              slot.mergedCount > 0 ? (
                <span
                  key={slot.weekStart}
                  aria-hidden="true"
                  className={`pointer-events-none absolute -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-[var(--sp-surface)] ${
                    slot.revertCount > 0
                      ? 'h-3 w-3 bg-[var(--sp-amber-fg)]'
                      : 'h-2.5 w-2.5 bg-[var(--sp-chart-stroke)]'
                  }`}
                  style={{ left: `${leftPct}%`, bottom: `${bottomPct}%` }}
                />
              ) : null,
            )}
          </div>
        </div>

        <div
          className="mt-2 grid gap-1 pl-11"
          style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}
        >
          {slots.map((slot) => {
            const active = slot.mergedCount > 0;
            return (
              <button
                key={slot.weekStart}
                type="button"
                disabled={!active}
                onClick={() => onSelectWeek(slot)}
                aria-label={`Week of ${slot.weekStart}: ${slot.mergedCount} merged PRs, ${slot.revertCount} corrective heuristics, median cycle ${slot.medianCycleTimeHours ?? 'n/a'} hours`}
                className={`flex min-h-12 flex-col items-center justify-center rounded-md px-1 py-1.5 text-center transition-colors ${
                  active
                    ? 'cursor-pointer hover:bg-[var(--sp-surface)]'
                    : 'cursor-default text-[var(--sp-text-faint)]'
                }`}
              >
                <span
                  className={`text-xs font-bold tabular-nums ${
                    active ? 'text-[var(--sp-text)]' : 'text-[var(--sp-text-faint)]'
                  }`}
                >
                  {slot.mergedCount}
                </span>
                <span className="font-mono text-xs text-[var(--sp-text-faint)]">
                  {slot.weekStart.slice(5)}
                </span>
                {slot.medianCycleTimeHours !== null ? (
                  <span className="font-mono text-xs text-[var(--sp-text-muted)] tabular-nums">
                    {slot.medianCycleTimeHours}h
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
