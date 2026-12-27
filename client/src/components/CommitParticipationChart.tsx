import type { CommitParticipation } from '../types/api.ts';

interface CommitParticipationChartProps {
  participation: CommitParticipation | undefined;
  heightClass?: string;
  showTimeframeLabel?: boolean;
  onRequestLoad?: () => void;
  isLoading?: boolean;
}

export function CommitParticipationChart({
  participation,
  heightClass = 'h-36',
  showTimeframeLabel = false,
  onRequestLoad,
  isLoading = false,
}: CommitParticipationChartProps) {
  if (!participation || participation.status !== 'available' || participation.all52w.length === 0) {
    const emptyMessage =
      participation?.status === 'computing'
        ? 'GitHub is still computing 52-week commit stats. Retry shortly.'
        : onRequestLoad
          ? 'Commit activity data is not loaded yet.'
          : 'Commit activity split unavailable.';

    if (!onRequestLoad) {
      return <p className="mt-3 text-xs text-[var(--sp-text-muted)]">{emptyMessage}</p>;
    }

    return (
      <div className="rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
        <p>{emptyMessage}</p>
        <button
          type="button"
          disabled={isLoading}
          onClick={onRequestLoad}
          className="sp-btn sp-btn-secondary mt-3"
        >
          {isLoading ? 'Fetching…' : 'Load Commit Cadence'}
        </button>
      </div>
    );
  }

  const maxWeekCommits = Math.max(1, ...participation.all52w);

  return (
    <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/45 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--sp-accent)]" aria-hidden="true" />
            Owner:{' '}
            <strong className="font-bold text-[var(--sp-text)]">{participation.ownerTotal}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--sp-brand)]" aria-hidden="true" />
            Community:{' '}
            <strong className="font-bold text-[var(--sp-text)]">
              {participation.communityTotal}
            </strong>
          </span>
        </div>
        {showTimeframeLabel ? (
          <span className="font-mono text-[11px] text-[var(--sp-text-muted)] tabular-nums">
            Last 52 weeks
          </span>
        ) : null}
      </div>

      <div
        aria-label="52-week commit cadence bar chart"
        className={`flex ${heightClass} items-end gap-[2px]`}
      >
        {participation.all52w.map((total, idx) => {
          const ownerVal = participation.owner52w[idx] ?? 0;
          const commVal = participation.community52w[idx] ?? 0;
          const hTotal = total > 0 ? Math.max(4, Math.round((total / maxWeekCommits) * 100)) : 2;
          const ownerFrac = total > 0 ? Math.round((ownerVal / total) * 100) : 0;
          return (
            <div
              key={idx}
              title={`Week ${idx + 1}: ${total} commits (${ownerVal} owner, ${commVal} community)`}
              className="flex h-full flex-1 flex-col justify-end"
            >
              <div
                className="flex w-full flex-col justify-end overflow-hidden rounded-t-[2px]"
                style={{ height: `${hTotal}%` }}
              >
                <div
                  className="w-full bg-[var(--sp-brand)]"
                  style={{ height: `${100 - ownerFrac}%` }}
                />
                <div
                  className="w-full bg-[var(--sp-accent)]"
                  style={{ height: `${ownerFrac}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
