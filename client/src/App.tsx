import { IconContext } from './components/icons.ts';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { shipTraceApi, WINDOW_OPTIONS } from './api/client.ts';
import { ComparisonView } from './components/ComparisonView.tsx';
import { HeaderBar } from './components/HeaderBar.tsx';
import { WORKSPACE_TABS, type WorkspaceTabId } from './components/WorkspaceTickerHeader.tsx';
import type { WindowFilter } from './types/api.ts';

const LazyWorkspaceView = lazy(() =>
  import('./components/WorkspaceView.tsx').then((m) => ({
    default: m.WorkspaceView,
  })),
);

function createDefaultQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 1,
      },
    },
  });
}

const VALID_WINDOWS = new Map<string, WindowFilter>(
  WINDOW_OPTIONS.map((opt) => [String(opt.value), opt.value]),
);
const VALID_TABS = new Map<string, WorkspaceTabId>(
  WORKSPACE_TABS.map((tab) => [tab.id, tab.id]),
);

function parseWindowParam(raw: string | null): WindowFilter {
  if (!raw) return 90;
  return VALID_WINDOWS.get(raw) ?? 90;
}

function parseTabParam(raw: string | null): WorkspaceTabId {
  if (!raw) return 'overview';
  return VALID_TABS.get(raw) ?? 'overview';
}

function parseUrlState(): {
  repoId: string | null;
  tab: WorkspaceTabId;
  windowDays: WindowFilter;
  excludeBots: boolean;
} {
  if (typeof window === 'undefined') {
    return { repoId: null, tab: 'overview', windowDays: 90, excludeBots: true };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    repoId: params.get('repo') || null,
    tab: parseTabParam(params.get('tab')),
    windowDays: parseWindowParam(params.get('window')),
    excludeBots: params.get('bots') !== '0',
  };
}

function writeUrlState(
  state: {
    repoId: string | null;
    tab: WorkspaceTabId;
    windowDays: WindowFilter;
    excludeBots: boolean;
  },
  replace = false,
): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams();
  if (state.repoId) params.set('repo', state.repoId);
  if (state.repoId && state.tab !== 'overview') params.set('tab', state.tab);
  if (state.windowDays !== 90) params.set('window', String(state.windowDays));
  if (!state.excludeBots) params.set('bots', '0');

  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl === currentUrl) return;

  if (replace) {
    window.history.replaceState(null, '', nextUrl);
  } else {
    window.history.pushState(null, '', nextUrl);
  }
}

function ShipTraceShell() {
  const initial = parseUrlState();
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(initial.repoId);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTabId>(initial.tab);
  const [sharedWindowDays, setSharedWindowDays] = useState<WindowFilter>(initial.windowDays);
  const [sharedExcludeBots, setSharedExcludeBots] = useState<boolean>(initial.excludeBots);

  useEffect(() => {
    const onPopState = () => {
      const next = parseUrlState();
      setSelectedRepoId(next.repoId);
      setWorkspaceTab(next.tab);
      setSharedWindowDays(next.windowDays);
      setSharedExcludeBots(next.excludeBots);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const repositoriesQuery = useQuery({
    queryKey: ['repositories', sharedWindowDays, sharedExcludeBots],
    queryFn: () =>
      shipTraceApi.listRepositories({
        windowDays: sharedWindowDays,
        excludeBots: sharedExcludeBots,
      }),
  });

  const rateLimitQuery = useQuery({
    queryKey: ['rate-limit'],
    queryFn: () => shipTraceApi.getRateLimit(),
    staleTime: 60_000,
  });

  const repositories = repositoriesQuery.data?.repositories ?? [];
  const selectedRepoItem = repositories.find(
    (item) => item.repository.id === selectedRepoId,
  );

  useEffect(() => {
    document.title = selectedRepoItem
      ? `${selectedRepoItem.repository.fullName} | ShipTrace`
      : 'ShipTrace | GitHub Delivery Intelligence';
  }, [selectedRepoItem]);

  const navigateToRepo = useCallback(
    (repoId: string | null, tab: WorkspaceTabId = 'overview') => {
      setSelectedRepoId(repoId);
      setWorkspaceTab(tab);
      writeUrlState({
        repoId,
        tab,
        windowDays: sharedWindowDays,
        excludeBots: sharedExcludeBots,
      });
    },
    [sharedWindowDays, sharedExcludeBots],
  );

  const handleChangeTab = useCallback(
    (tab: WorkspaceTabId) => {
      setWorkspaceTab(tab);
      writeUrlState(
        {
          repoId: selectedRepoId,
          tab,
          windowDays: sharedWindowDays,
          excludeBots: sharedExcludeBots,
        },
        true,
      );
    },
    [selectedRepoId, sharedWindowDays, sharedExcludeBots],
  );

  const handleChangeWindowDays = useCallback(
    (nextWindow: WindowFilter) => {
      setSharedWindowDays(nextWindow);
      writeUrlState(
        {
          repoId: selectedRepoId,
          tab: workspaceTab,
          windowDays: nextWindow,
          excludeBots: sharedExcludeBots,
        },
        true,
      );
    },
    [selectedRepoId, workspaceTab, sharedExcludeBots],
  );

  const handleToggleExcludeBots = useCallback(
    (nextExclude: boolean) => {
      setSharedExcludeBots(nextExclude);
      writeUrlState(
        {
          repoId: selectedRepoId,
          tab: workspaceTab,
          windowDays: sharedWindowDays,
          excludeBots: nextExclude,
        },
        true,
      );
    },
    [selectedRepoId, workspaceTab, sharedWindowDays],
  );

  const handleAddRepository = () => {
    navigateToRepo(null, 'overview');
    window.setTimeout(() => {
      document.getElementById('add-repo-input')?.focus();
    }, 0);
  };

  return (
    <div className="sp-page-bg min-h-dvh text-[var(--sp-text)] lg:flex">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <HeaderBar
        rateLimit={rateLimitQuery.data?.rateLimit ?? null}
        rateLimitLoading={rateLimitQuery.isLoading || rateLimitQuery.isFetching}
        repositoriesLoading={repositoriesQuery.isLoading}
        onRefreshRateLimit={() => void rateLimitQuery.refetch()}
        repositories={repositories}
        selectedRepoId={selectedRepoId}
        selectedRepoName={selectedRepoItem?.repository.fullName}
        onSelectRepository={(id) => navigateToRepo(id, 'overview')}
        onBackToOverview={selectedRepoId ? () => navigateToRepo(null, 'overview') : undefined}
        onAddRepository={handleAddRepository}
      />

      <div className="min-w-0 flex-1">
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-[88rem] px-4 pt-5 pb-16 sm:px-6 lg:px-8 lg:pt-6 lg:pb-20"
        >
          {selectedRepoId ? (
            <Suspense
              fallback={
                <div className="space-y-4">
                  <div className="h-36 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
                  <div className="h-24 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
                  <div className="grid gap-4 lg:grid-cols-[1.85fr_1fr]">
                    <div className="h-72 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
                    <div className="h-72 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
                  </div>
                </div>
              }
            >
              <LazyWorkspaceView
                key={selectedRepoId}
                repositoryId={selectedRepoId}
                activeTab={workspaceTab}
                onChangeTab={handleChangeTab}
                windowDays={sharedWindowDays}
                excludeBots={sharedExcludeBots}
                onChangeWindowDays={handleChangeWindowDays}
                onToggleExcludeBots={handleToggleExcludeBots}
                onBackToComparison={() => navigateToRepo(null, 'overview')}
              />
            </Suspense>
          ) : (
            <ComparisonView
              repositories={repositories}
              isLoading={repositoriesQuery.isLoading}
              isFetching={repositoriesQuery.isFetching}
              errorMessage={
                repositoriesQuery.isError && repositoriesQuery.error instanceof Error
                  ? repositoriesQuery.error.message
                  : null
              }
              windowDays={sharedWindowDays}
              excludeBots={sharedExcludeBots}
              onChangeWindowDays={handleChangeWindowDays}
              onToggleExcludeBots={handleToggleExcludeBots}
              onSelectRepository={(id) => navigateToRepo(id, 'overview')}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export function App({ queryClient }: { queryClient?: QueryClient } = {}) {
  const [client] = useState(() => queryClient ?? createDefaultQueryClient());

  return (
    <IconContext.Provider value={{ size: 16, weight: 'regular' }}>
      <QueryClientProvider client={client}>
        <ShipTraceShell />
      </QueryClientProvider>
    </IconContext.Provider>
  );
}
