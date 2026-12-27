import type {
  EvidenceSelection,
  ProvenancedMetric,
  SizeBucketSummary,
} from '../types/api.ts';

interface PrSizeBucketsListProps {
  buckets: SizeBucketSummary[];
  metric: ProvenancedMetric<number | null>;
  onInspectEvidence: (selection: EvidenceSelection) => void;
  compact?: boolean;
}

export function PrSizeBucketsList({
  buckets,
  metric,
  onInspectEvidence,
  compact = false,
}: PrSizeBucketsListProps) {
  const totalSampledPrs = buckets.reduce((sum, b) => sum + b.count, 0);
  const maxBucketCount = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {buckets.map((bucket) => {
        const pct = totalSampledPrs > 0 ? Math.round((bucket.count / totalSampledPrs) * 100) : 0;
        const fill =
          bucket.count > 0 ? Math.max(4, Math.round((bucket.count / maxBucketCount) * 100)) : 0;
        return (
          <button
            key={bucket.bucket}
            type="button"
            disabled={bucket.prNumbers.length === 0}
            onClick={() =>
              onInspectEvidence({
                title: `PR Size Tier: ${bucket.bucket} (${bucket.range})`,
                subtitle: `${bucket.count} sampled PRs (${pct}%)`,
                metric,
                evidenceType: 'pull_requests',
                evidenceIds: bucket.prNumbers,
              })
            }
            className={`relative flex w-full items-center justify-between gap-2 overflow-hidden border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/35 text-left transition-colors hover:border-[var(--sp-accent)] disabled:cursor-default disabled:opacity-45 ${
              compact ? 'rounded-lg px-3 py-2 text-xs' : 'rounded-xl px-3.5 py-2.5'
            }`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--sp-bar-soft)]"
              style={{ width: `${fill}%` }}
            />
            <div className="relative flex items-center gap-2.5">
              {compact ? (
                <span className="font-mono font-bold text-[var(--sp-text)]">{bucket.bucket}</span>
              ) : (
                <span className="inline-flex h-6 min-w-7 items-center justify-center rounded-md border border-[var(--sp-border)] bg-[var(--sp-surface)] px-1.5 font-mono text-[11px] font-bold text-[var(--sp-text)]">
                  {bucket.bucket}
                </span>
              )}
              <span className="text-xs font-medium text-[var(--sp-text-muted)]">
                {bucket.range}
              </span>
            </div>
            <span
              className={`relative tabular-nums ${
                compact
                  ? 'font-mono text-[11px] font-semibold text-[var(--sp-text)]'
                  : 'text-xs'
              }`}
            >
              {compact ? (
                `${bucket.count} (${pct}%)`
              ) : (
                <>
                  <strong className="font-bold text-[var(--sp-text)]">{bucket.count} PRs</strong>{' '}
                  <span className="text-[var(--sp-text-muted)]">({pct}%)</span>
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
