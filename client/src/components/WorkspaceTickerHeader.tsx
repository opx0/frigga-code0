import {
  ArchiveIcon,
  ArrowsClockwiseIcon,
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockCounterClockwiseIcon,
  DownloadSimpleIcon,
  FunnelIcon,
  GitBranchIcon,
  GitForkIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  GlobeIcon,
  PulseIcon,
  RobotIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
  ShieldWarningIcon,
  StarIcon,
  TagIcon,
  UsersThreeIcon,
  WarningIcon,
  type Icon,
} from './icons.ts';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { WINDOW_OPTIONS } from '../api/client.ts';
import {
  downloadRepoDossierJson,
  downloadRepoDossierMarkdown,
} from '../lib/dossierExport.ts';
import { formatCompactNum, formatRelativeDate, formatSizeKb } from '../lib/format.ts';
import type { AnalyticsFilters, RepositoryAnalyticsResult } from '../types/api.ts';

export type WorkspaceTabId =
  | 'overview'
  | 'code-flow'
  | 'releases'
  | 'verification'
  | 'contributors'
  | 'governance';

export const WORKSPACE_TABS: Array<{ id: WorkspaceTabId; label: string; icon: Icon }> = [
  { id: 'overview', label: 'Overview', icon: ChartBarIcon },
  { id: 'code-flow', label: 'Code Flow & PRs', icon: GitPullRequestIcon },
  { id: 'releases', label: 'Releases & Shipping', icon: RocketLaunchIcon },
  { id: 'verification', label: 'Verification, CI & Hygiene', icon: ShieldCheckIcon },
  { id: 'contributors', label: 'Contributors & Issues', icon: UsersThreeIcon },
  { id: 'governance', label: 'Team Governance & History', icon: ClockCounterClockwiseIcon },
];

const LANG_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#d9a404',
  CSS: '#563d7c',
  HTML: '#e34c26',
  Rust: '#b7410e',
  Swift: '#f05138',
  Python: '#3572a5',
  Go: '#00add8',
  Shell: '#4f8a4b',
  Vue: '#41b883',
  Svelte: '#ff3e00',
  C: '#555555',
  'C++': '#f34b7d',
};

function langColor(name: string, idx: number): string {
  if (LANG_COLORS[name]) return LANG_COLORS[name]!;
  const fallback = ['#0d6b45', '#1b4f86', '#7f4708', '#3e489e', '#6c7d74'];
  return fallback[idx % fallback.length]!;
}

interface WorkspaceTickerHeaderProps {
  data: RepositoryAnalyticsResult;
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  filters: AnalyticsFilters;
  onChangeFilters: (updater: (prev: AnalyticsFilters) => AnalyticsFilters) => void;
  onBackToComparison?: () => void;
  onSync: () => void;
  isSyncing: boolean;
  onRefreshHeaderFootprint?: () => void;
  isRefreshingHeader?: boolean;
  syncMessage: string | null;
  onDismissSyncMessage: () => void;
}

export function WorkspaceTickerHeader({
  data,
  activeTab,
  onSelectTab,
  filters,
  onChangeFilters,
  onBackToComparison,
  onSync,
  isSyncing,
  onRefreshHeaderFootprint,
  isRefreshingHeader = false,
  syncMessage,
  onDismissSyncMessage,
}: WorkspaceTickerHeaderProps) {
  const repo = data.repository;
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const exportTimerRef = useRef<number | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  const showExportNotice = (message: string) => {
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
    }
    setExportSuccess(message);
    exportTimerRef.current = window.setTimeout(() => {
      setExportSuccess(null);
      exportTimerRef.current = null;
    }, 2500);
  };

  const isSynced = repo.syncStatus === 'synced';
  const isPartialSync = repo.syncStatus === 'partial' || repo.syncStatus === 'rate_limited';

  const passCount = data.objectives.filter((o) => o.status === 'pass').length;
  const breachCount = data.objectives.filter((o) => o.status === 'breach').length;

  const languages = repo.languages ?? [];
  const topLanguages = languages.slice(0, 4);
  const otherPct =
    languages.length > 4
      ? Math.max(
          0,
          Math.round(languages.slice(4).reduce((sum, l) => sum + l.pct, 0) * 10) / 10,
        )
      : 0;

  const handleExportMarkdown = () => {
    downloadRepoDossierMarkdown(data);
    showExportNotice('Exported Markdown dossier');
  };

  const handleExportJson = () => {
    downloadRepoDossierJson(data);
    showExportNotice('Exported JSON dossier');
  };

  const handleTabKeyDown = (idx: number, e: KeyboardEvent<HTMLButtonElement>) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % WORKSPACE_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = WORKSPACE_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = WORKSPACE_TABS[nextIdx]!;
      onSelectTab(targetTab.id);
      const btn = tabRefs.current[nextIdx];
      btn?.focus();
      btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const hasFootprint =
    repo.starsCount !== null && repo.starsCount !== undefined && languages.length > 0;

  const windowPrBusFactor = data.distributions.busFactor?.windowPrBusFactor ?? null;
  const missingSecurityMd =
    data.extendedIntel?.verification?.communityProfile.status === 'available' &&
    !data.extendedIntel.verification.communityProfile.files?.security;
  const selfMergedMetric = data.metrics.selfMergedPrRatePct;
  const showSelfMergedSignal =
    selfMergedMetric?.status === 'ok' && (selfMergedMetric.value ?? 0) >= 50;

  return (
    <section
      aria-label="Repository ticker header"
      className="sp-card overflow-hidden rounded-2xl"
    >
      <div className="px-4 pt-4 pb-3.5 sm:px-6">
        <div className="flex flex-col gap-3.5 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              {onBackToComparison ? (
                <button
                  type="button"
                  onClick={onBackToComparison}
                  aria-label="Back to Profile Comparison"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-silver)] transition-colors hover:border-[var(--sp-border-strong)] hover:bg-[var(--sp-surface)] hover:text-[var(--sp-text)]"
                >
                  <ArrowLeftIcon size={14} weight="bold" aria-hidden="true" />
                </button>
              ) : null}

              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--sp-brand)] text-[var(--sp-brand-ink)]"
              >
                <GitBranchIcon size={16} weight="bold" />
              </span>

              <h1 className="font-display truncate text-xl font-extrabold tracking-[-0.03em] text-[var(--sp-text)] sm:text-2xl">
                {repo.fullName}
              </h1>

              <span className="rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sp-text-silver)]">
                {repo.profileLabel}
              </span>

              {data.objectives.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onSelectTab('governance')}
                  title="Jump to Delivery Objectives"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums transition-opacity hover:opacity-85 ${
                    breachCount > 0 ? 'sp-tone-rose' : 'sp-tone-emerald'
                  }`}
                >
                  {breachCount > 0 ? (
                    <>
                      <WarningIcon size={11} weight="fill" aria-hidden="true" />
                      <span>{breachCount} Breach</span>
                    </>
                  ) : (
                    <>
                      <CheckCircleIcon size={11} weight="fill" aria-hidden="true" />
                      <span>
                        {passCount}/{data.objectives.length} Pass
                      </span>
                    </>
                  )}
                </button>
              ) : null}

              {repo.isArchived ? (
                <span className="sp-tone-amber inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold">
                  <ArchiveIcon size={11} weight="fill" aria-hidden="true" />
                  <span>Archived</span>
                </span>
              ) : null}

              {repo.isFork ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--sp-text-muted)]">
                  <GitForkIcon size={11} weight="bold" aria-hidden="true" />
                  <span>Fork</span>
                </span>
              ) : null}

              {windowPrBusFactor !== null ? (
                <button
                  type="button"
                  onClick={() => onSelectTab('contributors')}
                  aria-label={`Bus Factor: ${windowPrBusFactor} — inspect contributors`}
                  className={`inline-flex min-h-6 min-w-6 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sp-accent)] ${
                    windowPrBusFactor === 1 ? 'sp-tone-amber' : 'sp-tone-emerald'
                  }`}
                >
                  <UsersThreeIcon size={11} weight="fill" aria-hidden="true" />
                  <span>Bus Factor: {windowPrBusFactor}</span>
                </button>
              ) : null}

              {missingSecurityMd ? (
                <button
                  type="button"
                  onClick={() => onSelectTab('verification')}
                  aria-label="No SECURITY.md — inspect repository hygiene"
                  className="sp-tone-amber inline-flex min-h-6 min-w-6 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sp-accent)]"
                >
                  <ShieldWarningIcon size={11} weight="fill" aria-hidden="true" />
                  <span>No SECURITY.md</span>
                </button>
              ) : null}

              {showSelfMergedSignal && selfMergedMetric ? (
                <button
                  type="button"
                  onClick={() => onSelectTab('verification')}
                  aria-label={`${selfMergedMetric.displayValue} Self-Merged — inspect review rigor`}
                  className="inline-flex min-h-6 min-w-6 cursor-pointer items-center gap-1 rounded-full border border-[var(--sp-border-control)] bg-[var(--sp-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sp-text-silver)] tabular-nums transition-colors hover:border-[var(--sp-border-strong)] hover:text-[var(--sp-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sp-accent)]"
                >
                  <GitMergeIcon size={11} weight="bold" aria-hidden="true" />
                  <span>{selfMergedMetric.displayValue} Self-Merged</span>
                </button>
              ) : null}
            </div>

            {repo.description ? (
              <p className="mt-2 truncate text-xs text-[var(--sp-text-muted)]" title={repo.description}>
                {repo.description}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                isSynced
                  ? 'sp-tone-emerald'
                  : isPartialSync
                    ? 'sp-tone-amber'
                    : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-muted)]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isSynced ? 'bg-[var(--sp-emerald-fg)]' : 'bg-[var(--sp-amber-fg)]'
                }`}
                aria-hidden="true"
              />
              <span>
                {repo.lastSyncedAt
                  ? `Synced ${formatRelativeDate(repo.lastSyncedAt)}`
                  : `Status: ${repo.syncStatus}`}
              </span>
            </span>

            <button
              type="button"
              onClick={onSync}
              disabled={isSyncing}
              className="sp-btn sp-btn-primary"
            >
              <ArrowsClockwiseIcon
                size={13}
                weight="bold"
                className={isSyncing ? 'animate-spin' : ''}
                aria-hidden="true"
              />
              <span>{isSyncing ? 'Syncing…' : 'Sync'}</span>
            </button>

            <div className="inline-flex items-center rounded-full border border-[var(--sp-border-control)] bg-[var(--sp-surface)] p-0.5">
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--sp-text-silver)] transition-colors hover:bg-[var(--sp-surface-muted)] hover:text-[var(--sp-text)]"
                title="Download Markdown dossier"
              >
                <DownloadSimpleIcon size={12} weight="bold" aria-hidden="true" />
                <span>Export Dossier</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="rounded-full border-l border-[var(--sp-border)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--sp-text-muted)] transition-colors hover:bg-[var(--sp-surface-muted)] hover:text-[var(--sp-text)]"
                title="Download JSON dossier"
              >
                JSON
              </button>
            </div>

            <a
              href={repo.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${repo.fullName} on GitHub`}
              className="sp-btn sp-btn-secondary"
            >
              <span>GitHub</span>
              <ArrowSquareOutIcon size={12} weight="bold" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[var(--sp-border-rule)] pt-3 text-[11.5px]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[var(--sp-text-muted)] tabular-nums">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--sp-text-silver)]">
              <GitBranchIcon size={12} aria-hidden="true" />
              {repo.defaultBranch}
            </span>
            {repo.licenseName ? (
              <span className="rounded border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--sp-text-silver)]">
                {repo.licenseName}
              </span>
            ) : null}
            {repo.homepage ? (
              <a
                href={
                  /^https?:\/\//i.test(repo.homepage)
                    ? repo.homepage
                    : `https://${repo.homepage}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--sp-accent)] hover:underline"
              >
                <GlobeIcon size={12} aria-hidden="true" />
                <span className="max-w-44 truncate">
                  {repo.homepage.replace(/^https?:\/\//i, '')}
                </span>
              </a>
            ) : null}
            {repo.createdAtGh ? (
              <span>Created {new Date(repo.createdAtGh).getFullYear()}</span>
            ) : null}
            {repo.pushedAtGh ? <span>Pushed {formatRelativeDate(repo.pushedAtGh)}</span> : null}

            {(repo.topics ?? []).slice(0, 4).map((topic) => (
              <span
                key={topic}
                className="rounded-full bg-[var(--sp-surface-muted)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--sp-text-muted)]"
              >
                #{topic}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 tabular-nums">
            {hasFootprint ? (
              <>
                <span className="inline-flex items-center gap-1 text-[var(--sp-text-silver)]">
                  <StarIcon size={12} weight="fill" className="text-[var(--sp-amber-fg)]" aria-hidden="true" />
                  <strong className="font-bold text-[var(--sp-text)]">
                    {formatCompactNum(repo.starsCount)}
                  </strong>
                  <span className="text-[var(--sp-text-muted)]">stars</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--sp-text-silver)]">
                  <GitForkIcon size={12} className="text-[var(--sp-text-muted)]" aria-hidden="true" />
                  <strong className="font-bold text-[var(--sp-text)]">
                    {formatCompactNum(repo.forksCount)}
                  </strong>
                  <span className="text-[var(--sp-text-muted)]">forks</span>
                </span>
                <span className="text-[var(--sp-text-muted)]">
                  <strong className="font-bold text-[var(--sp-text)]">
                    {formatCompactNum(repo.openIssuesCount)}
                  </strong>{' '}
                  open issues
                </span>
                <span className="font-mono text-[11px] text-[var(--sp-text-muted)]">
                  {formatSizeKb(repo.sizeKb)}
                </span>
              </>
            ) : onRefreshHeaderFootprint ? (
              <button
                type="button"
                onClick={onRefreshHeaderFootprint}
                disabled={isRefreshingHeader}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sp-accent)] hover:border-[var(--sp-accent)]"
              >
                <PulseIcon size={12} aria-hidden="true" />
                <span>{isRefreshingHeader ? 'Loading footprint…' : 'Load GitHub footprint'}</span>
              </button>
            ) : null}
          </div>
        </div>

        {topLanguages.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <div
              aria-label="Language composition bar"
              className="flex h-1.5 min-w-36 flex-1 overflow-hidden rounded-full bg-[var(--sp-surface-muted)] sm:max-w-xs"
            >
              {topLanguages.map((lang, idx) => (
                <div
                  key={lang.name}
                  style={{
                    width: `${Math.max(2, lang.pct)}%`,
                    backgroundColor: langColor(lang.name, idx),
                  }}
                  title={`${lang.name}: ${lang.pct}%`}
                />
              ))}
              {otherPct > 0 ? (
                <div
                  style={{ width: `${otherPct}%`, backgroundColor: '#9aa7a0' }}
                  title={`Other: ${otherPct}%`}
                />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--sp-text-muted)] tabular-nums">
              {topLanguages.map((lang, idx) => (
                <span key={lang.name} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: langColor(lang.name, idx) }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[var(--sp-text-silver)]">{lang.name}</span>
                  <span>{lang.pct}%</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {exportSuccess ? (
          <p role="status" className="mt-2 text-[11px] font-semibold text-[var(--sp-accent)]">
            {exportSuccess}
          </p>
        ) : null}

        {repo.enrichmentStatus === 'partial' ||
        repo.enrichmentStatus === 'rate_limited' ||
        repo.syncStatus === 'partial' ? (
          <div
            role="status"
            className="sp-tone-amber mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs"
          >
            <WarningIcon size={14} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
            <span>
              <strong className="font-semibold">
                {repo.enrichmentStatus === 'partial' || repo.enrichmentStatus === 'rate_limited'
                  ? 'Partial enrichment:'
                  : 'Partial sync:'}
              </strong>{' '}
              {repo.enrichmentNote ??
                'Secondary PR enrichment degraded cleanly; base PR velocity and releases remain intact.'}
            </span>
          </div>
        ) : null}

        {syncMessage ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)] px-3 py-2 text-xs text-[var(--sp-text)]"
          >
            <span>{syncMessage}</span>
            <button
              type="button"
              onClick={onDismissSyncMessage}
              className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold text-[var(--sp-accent)] hover:bg-[var(--sp-surface)]"
            >
              Dismiss
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col justify-between gap-2 border-t border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 px-3 pt-1 sm:px-5 lg:flex-row lg:items-center">
        <div
          role="tablist"
          aria-label="Repository workspace tabs"
          className="sp-tablist"
        >
          {WORKSPACE_TABS.map((tab, idx) => {
            const selected = activeTab === tab.id;
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`workspace-tab-${tab.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(idx, e)}
                className="sp-tab"
              >
                <TabIcon
                  size={14}
                  weight={selected ? 'fill' : 'regular'}
                  className={selected ? 'flex-none text-[var(--sp-accent)]' : 'flex-none'}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div
          role="search"
          aria-label="Global workspace filters"
          className="flex flex-wrap items-center gap-2 pb-2 lg:pb-1"
        >
          <FunnelIcon size={12} weight="fill" className="hidden text-[var(--sp-accent)] sm:block" aria-hidden="true" />
          <div role="group" aria-label="Analysis time window" className="sp-segmented">
            {WINDOW_OPTIONS.map((opt) => {
              const active = filters.windowDays === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      windowDays: opt.value,
                    }))
                  }
                  className="sp-segmented-btn"
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <label className="sr-only" htmlFor="ticker-stream-select">
            Tag stream filter
          </label>
          <select
            id="ticker-stream-select"
            value={filters.tagStream}
            onChange={(e) =>
              onChangeFilters((prev) => ({ ...prev, tagStream: e.target.value }))
            }
            className="min-h-7.5 rounded-full border border-[var(--sp-border-strong)] bg-[var(--sp-surface)] px-2.5 text-[11px] font-semibold text-[var(--sp-text)] focus:border-[var(--sp-accent)] focus:outline-none"
          >
            <option value="all">Stream: all ({data.availableTagStreams.length})</option>
            {data.availableTagStreams.map((stream) => (
              <option key={stream} value={stream}>
                {stream}
              </option>
            ))}
          </select>

          <label
            htmlFor="ticker-exclude-bots"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sp-text-silver)] hover:border-[var(--sp-border-strong)]"
          >
            <input
              id="ticker-exclude-bots"
              type="checkbox"
              checked={filters.excludeBots}
              onChange={(e) =>
                onChangeFilters((prev) => ({ ...prev, excludeBots: e.target.checked }))
              }
              className="h-3 w-3"
            />
            <RobotIcon size={12} aria-hidden="true" />
            <span>No bots</span>
          </label>

          <label
            htmlFor="ticker-prereleases"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sp-text-silver)] hover:border-[var(--sp-border-strong)]"
          >
            <input
              id="ticker-prereleases"
              type="checkbox"
              checked={filters.includePrereleases}
              onChange={(e) =>
                onChangeFilters((prev) => ({ ...prev, includePrereleases: e.target.checked }))
              }
              className="h-3 w-3"
            />
            <TagIcon size={12} aria-hidden="true" />
            <span>Pre</span>
          </label>
        </div>
      </div>
    </section>
  );
}
