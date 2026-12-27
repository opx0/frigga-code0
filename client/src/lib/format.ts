import type {
  EnrichedPrEvidence,
  EvidenceSelection,
  ProvenancedMetric,
  ReleaseEvidence,
  SyncSummary,
} from '../types/api.ts';

export function buildScatterPrEvidenceSelection(
  pr: EnrichedPrEvidence,
  medianSizeMetric: ProvenancedMetric<number | null>,
): EvidenceSelection {
  return {
    title: `PR #${pr.number}: ${pr.title}`,
    subtitle: `${medianSizeMetric.provenance} · ${pr.enrichment?.totalLines ?? 0} lines · ${pr.cycleTimeHours ?? 'n/a'}h cycle`,
    metric: medianSizeMetric,
    evidenceType: 'pull_requests',
    evidenceIds: [pr.number],
  };
}

export function buildReleaseEvidenceSelection(
  rel: ReleaseEvidence,
  releaseIntervalMetric: ProvenancedMetric<number | null>,
): EvidenceSelection {
  return {
    title: `Release ${rel.tagName}`,
    subtitle: `${rel.tagStream} · published ${formatDateShort(rel.publishedAtGh)}`,
    metric: releaseIntervalMetric,
    evidenceType: 'releases',
    evidenceIds: [rel.githubReleaseId],
  };
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return 'n/a';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'n/a';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDaysAgo(days: number): string {
  if (days < 1) return 'today';
  return `${Math.round(days)}d ago`;
}

export function formatCompactNum(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'n/a';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

export function formatSizeKb(kb: number | null | undefined): string {
  if (kb === null || kb === undefined) return 'n/a';
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return 'n/a';
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return 'n/a';
  const diffDays = Math.floor((Date.now() - ms) / 86_400_000);
  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return '1d ago';
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatDateShort(iso);
}

export function formatDuration(sec: number | null): string {
  if (sec === null) return 'n/a';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export function formatDelta(
  current: number | null,
  previous: number | null,
  unit: string,
  lowerIsBetter: boolean,
): { label: string; tone: string } | null {
  if (current === null || previous === null) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return { label: '0', tone: 'text-[var(--sp-text-muted)]' };
  const improved = lowerIsBetter ? diff < 0 : diff > 0;
  return {
    label: `${diff > 0 ? `+${diff}` : diff}${unit}`,
    tone: improved ? 'text-[var(--sp-emerald-fg)]' : 'text-[var(--sp-rose-fg)]',
  };
}

export function formatSyncFeedback(summary: SyncSummary, includeRepoName = false): string {
  const prefix = includeRepoName ? `${summary.fullName}: ` : '';
  if (summary.prsNotModified && summary.releasesNotModified) {
    return `${prefix}Up to date (no changes since last sync). Existing PRs, releases, and annotations preserved.`;
  }
  const noteSuffix = summary.enrichmentNote ? ` Note: ${summary.enrichmentNote}` : '';
  return `${prefix}Sync "${summary.syncStatus}" complete: ${summary.pullRequestsUpserted} PRs updated, ${summary.releasesUpserted} releases updated, ${summary.pullRequestsEnriched} newly enriched PRs.${noteSuffix}`;
}
