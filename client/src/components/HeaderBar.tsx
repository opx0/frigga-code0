import {
  ArrowsClockwiseIcon,
  GaugeIcon,
  GitBranchIcon,
  GitMergeIcon,
  PlusIcon,
  SquaresFourIcon,
  WarningIcon,
} from './icons.ts';
import type { RateLimitInfo, RepositoryListItem } from '../types/api.ts';

interface HeaderBarProps {
  rateLimit: RateLimitInfo | null;
  rateLimitLoading: boolean;
  repositoriesLoading?: boolean;
  onRefreshRateLimit: () => void;
  repositories?: RepositoryListItem[];
  selectedRepoId?: string | null;
  selectedRepoName?: string;
  onSelectRepository?: (repoId: string) => void;
  onBackToOverview?: () => void;
  onAddRepository: () => void;
}

function formatResetTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getQuotaMeta(rateLimit: RateLimitInfo | null) {
  const remaining = rateLimit?.remaining;
  const limit = rateLimit?.limit;
  const hasQuota =
    remaining !== null &&
    remaining !== undefined &&
    limit !== null &&
    limit !== undefined &&
    limit > 0;
  const quotaPct = hasQuota
    ? Math.max(4, Math.min(100, Math.round((remaining / limit) * 100)))
    : 100;
  const isLow = remaining !== null && remaining !== undefined && remaining <= 10;
  const isExhausted = remaining === 0;
  const resetLabel = formatResetTime(rateLimit?.resetAt ?? null);
  return { remaining, limit, hasQuota, quotaPct, isLow, isExhausted, resetLabel };
}

export function HeaderBar({
  rateLimit,
  rateLimitLoading,
  repositoriesLoading = false,
  onRefreshRateLimit,
  repositories = [],
  selectedRepoId,
  selectedRepoName,
  onSelectRepository,
  onBackToOverview,
  onAddRepository,
}: HeaderBarProps) {
  const { remaining, limit, hasQuota, quotaPct, isLow, isExhausted, resetLabel } =
    getQuotaMeta(rateLimit);

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-[var(--sp-border)] bg-[var(--sp-rail)] px-4 py-5 lg:flex">
        <button
          type="button"
          onClick={onBackToOverview}
          disabled={!onBackToOverview}
          className="flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 py-1 text-left disabled:cursor-default"
        >
          <GitMergeIcon
            size={20}
            weight="fill"
            className="flex-none text-[var(--sp-accent)]"
            aria-hidden="true"
          />
          <span className="font-display text-lg font-extrabold leading-none tracking-[-0.025em] text-[var(--sp-text)]">
            ShipTrace
          </span>
        </button>

        <nav aria-label="Primary navigation" className="mt-7 flex min-h-0 flex-1 flex-col">
          <button
            type="button"
            onClick={onBackToOverview}
            aria-current={!selectedRepoId ? 'page' : undefined}
            className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
              !selectedRepoId
                ? 'bg-[var(--sp-nav-active)] font-bold text-[var(--sp-text)]'
                : 'font-medium text-[var(--sp-text-muted)] hover:bg-[var(--sp-surface)]/70 hover:text-[var(--sp-text)]'
            }`}
          >
            <SquaresFourIcon
              size={17}
              weight={!selectedRepoId ? 'fill' : 'regular'}
              className={`flex-none ${!selectedRepoId ? 'text-[var(--sp-accent)]' : ''}`}
              aria-hidden="true"
            />
            <span>Profile Comparison</span>
            {!repositoriesLoading && repositories.length > 0 ? (
              <span className="ml-auto text-xs font-semibold text-[var(--sp-text-faint)] tabular-nums">
                {repositories.length}
              </span>
            ) : null}
          </button>

          {repositories.length > 0 ? (
            <div className="mt-6 flex min-h-0 flex-col">
              <p className="px-3 text-xs font-semibold text-[var(--sp-text-faint)]">
                Repositories
              </p>
              <div className="mt-1.5 max-h-[45vh] space-y-0.5 overflow-y-auto">
                {repositories.map(({ repository: repo }) => {
                  const active = selectedRepoId === repo.id;
                  return (
                    <button
                      key={repo.id}
                      type="button"
                      onClick={() => onSelectRepository?.(repo.id)}
                      aria-current={active ? 'page' : undefined}
                      title={repo.fullName}
                      className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                        active
                          ? 'bg-[var(--sp-nav-active)] font-bold text-[var(--sp-text)]'
                          : 'font-medium text-[var(--sp-text-muted)] hover:bg-[var(--sp-surface)]/70 hover:text-[var(--sp-text)]'
                      }`}
                    >
                      <GitBranchIcon
                        size={16}
                        weight={active ? 'fill' : 'regular'}
                        className={`flex-none ${active ? 'text-[var(--sp-accent)]' : ''}`}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[13px]">{repo.fullName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onAddRepository}
            className="mt-2 flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-[var(--sp-text-muted)] transition-colors hover:bg-[var(--sp-surface)]/70 hover:text-[var(--sp-text)]"
          >
            <PlusIcon size={16} className="flex-none" aria-hidden="true" />
            <span>Add repository</span>
          </button>

          <div className="min-h-6 flex-1" />
        </nav>

        <div className="mt-4 border-t border-[var(--sp-border)] pt-4">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-semibold text-[var(--sp-text-muted)]">
              GitHub API quota
            </span>
            <button
              type="button"
              onClick={onRefreshRateLimit}
              disabled={rateLimitLoading}
              aria-label="Refresh GitHub API rate limit status"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--sp-text-faint)] transition-colors hover:bg-[var(--sp-surface)] hover:text-[var(--sp-text)] disabled:opacity-50"
            >
              <ArrowsClockwiseIcon
                size={14}
                className={rateLimitLoading ? 'animate-spin' : ''}
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="mt-1 flex items-baseline gap-1 px-1" aria-live="polite">
            {rateLimitLoading && !rateLimit ? (
              <span className="text-xs font-medium text-[var(--sp-text-faint)]">
                Checking quota…
              </span>
            ) : hasQuota ? (
              <>
                <strong
                  className={`text-sm font-bold leading-none tabular-nums ${
                    isExhausted
                      ? 'text-[var(--sp-rose-fg)]'
                      : isLow
                        ? 'text-[var(--sp-amber-fg)]'
                        : 'text-[var(--sp-text)]'
                  }`}
                >
                  {remaining}
                </strong>
                <span className="text-xs font-medium text-[var(--sp-text-muted)] tabular-nums">
                  / {limit} remaining
                </span>
              </>
            ) : (
              <span className="text-xs font-semibold text-[var(--sp-text-muted)]">
                Offline-safe mode
              </span>
            )}
          </div>

          {hasQuota ? (
            <>
              <div
                aria-hidden="true"
                className="mx-1 mt-2 h-1.5 w-[calc(100%-0.5rem)] overflow-hidden rounded-full bg-[var(--sp-border)]"
              >
                <div
                  className={`h-full rounded-full transition-[width] ${
                    isExhausted
                      ? 'bg-[var(--sp-rose-fg)]'
                      : isLow
                        ? 'bg-[var(--sp-amber-fg)]'
                        : 'bg-[var(--sp-accent)]'
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
              <p className="mt-2 px-1 text-xs font-medium text-[var(--sp-text-faint)]">
                {resetLabel ? `Resets at ${resetLabel}` : 'No reset time reported'}
              </p>
            </>
          ) : !rateLimitLoading ? (
            <p className="mt-1 px-1 text-xs leading-relaxed font-medium text-[var(--sp-text-faint)]">
              Preseeded snapshots stay available offline.
            </p>
          ) : null}
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-[var(--sp-border)] bg-[var(--sp-rail)] lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <button
            type="button"
            onClick={onBackToOverview}
            disabled={!onBackToOverview}
            className="flex min-h-10 min-w-0 items-center gap-2 text-left disabled:cursor-default"
          >
            <GitMergeIcon
              size={19}
              weight="fill"
              className="flex-none text-[var(--sp-accent)]"
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="font-display block text-base font-extrabold leading-tight tracking-[-0.02em] text-[var(--sp-text)]">
                ShipTrace
              </span>
              <span className="block truncate text-xs font-medium text-[var(--sp-text-muted)]">
                {selectedRepoName ?? 'Profile Comparison'}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1">
            <div
              aria-live="polite"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--sp-text-muted)] tabular-nums"
            >
              {rateLimitLoading && !rateLimit ? (
                <span>Quota…</span>
              ) : hasQuota ? (
                <>
                  {isExhausted || isLow ? (
                    <WarningIcon
                      size={13}
                      weight="fill"
                      className={
                        isExhausted ? 'text-[var(--sp-rose-fg)]' : 'text-[var(--sp-amber-fg)]'
                      }
                      aria-hidden="true"
                    />
                  ) : (
                    <GaugeIcon
                      size={13}
                      weight="fill"
                      className="text-[var(--sp-accent)]"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {remaining}/{limit}
                  </span>
                </>
              ) : (
                <span>Offline-safe</span>
              )}
            </div>
            <button
              type="button"
              onClick={onRefreshRateLimit}
              disabled={rateLimitLoading}
              aria-label="Refresh GitHub API rate limit status"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface)] text-[var(--sp-text-muted)] transition-colors hover:text-[var(--sp-text)] disabled:opacity-50"
            >
              <ArrowsClockwiseIcon
                size={14}
                className={rateLimitLoading ? 'animate-spin' : ''}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5"
        >
          <button
            type="button"
            onClick={onBackToOverview}
            aria-current={!selectedRepoId ? 'page' : undefined}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              !selectedRepoId
                ? 'bg-[var(--sp-nav-active)] text-[var(--sp-text)]'
                : 'text-[var(--sp-text-muted)] hover:bg-[var(--sp-surface)]'
            }`}
          >
            <SquaresFourIcon
              size={14}
              weight={!selectedRepoId ? 'fill' : 'regular'}
              className={!selectedRepoId ? 'text-[var(--sp-accent)]' : ''}
              aria-hidden="true"
            />
            <span>Profile Comparison</span>
          </button>

          {repositories.map(({ repository: repo }) => {
            const active = selectedRepoId === repo.id;
            return (
              <button
                key={repo.id}
                type="button"
                onClick={() => onSelectRepository?.(repo.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--sp-nav-active)] font-semibold text-[var(--sp-text)]'
                    : 'text-[var(--sp-text-muted)] hover:bg-[var(--sp-surface)]'
                }`}
              >
                <GitBranchIcon
                  size={13}
                  weight={active ? 'fill' : 'regular'}
                  className={active ? 'text-[var(--sp-accent)]' : ''}
                  aria-hidden="true"
                />
                <span>{repo.name}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onAddRepository}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--sp-text-muted)] transition-colors hover:bg-[var(--sp-surface)] hover:text-[var(--sp-text)]"
          >
            <PlusIcon size={13} aria-hidden="true" />
            <span>Add</span>
          </button>
        </nav>
      </header>
    </>
  );
}
