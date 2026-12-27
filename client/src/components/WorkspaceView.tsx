import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { shipTraceApi } from '../api/client.ts';
import { formatSyncFeedback } from '../lib/format.ts';
import type { AnalyticsFilters, EvidenceSelection, WindowFilter } from '../types/api.ts';
import { EvidenceDrawer } from './EvidenceDrawer.tsx';
import { CodeFlowTab } from './tabs/CodeFlowTab.tsx';
import { ContributorsTab } from './tabs/ContributorsTab.tsx';
import { GovernanceTab } from './tabs/GovernanceTab.tsx';
import { OverviewTab } from './tabs/OverviewTab.tsx';
import { ReleasesTab } from './tabs/ReleasesTab.tsx';
import { VerificationTab } from './tabs/VerificationTab.tsx';
import { WorkspaceTickerHeader, type WorkspaceTabId } from './WorkspaceTickerHeader.tsx';

interface WorkspaceViewProps {
  repositoryId: string;
  activeTab: WorkspaceTabId;
  onChangeTab: (tab: WorkspaceTabId) => void;
  windowDays: WindowFilter;
  excludeBots: boolean;
  onChangeWindowDays: (next: WindowFilter) => void;
  onToggleExcludeBots: (next: boolean) => void;
  onBackToComparison?: () => void;
}

export function WorkspaceView({
  repositoryId,
  activeTab,
  onChangeTab,
  windowDays,
  excludeBots,
  onChangeWindowDays,
  onToggleExcludeBots,
  onBackToComparison,
}: WorkspaceViewProps) {
  const queryClient = useQueryClient();
  const [tagStream, setTagStream] = useState<string>('all');
  const [includePrereleases, setIncludePrereleases] = useState<boolean>(false);
  const [evidenceSelection, setEvidenceSelection] = useState<EvidenceSelection | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const filters = useMemo<AnalyticsFilters>(
    () => ({
      windowDays,
      excludeBots,
      tagStream,
      includePrereleases,
    }),
    [windowDays, excludeBots, tagStream, includePrereleases],
  );

  const handleChangeFilters = useCallback(
    (updater: (prev: AnalyticsFilters) => AnalyticsFilters) => {
      const next = updater(filters);
      if (next.windowDays !== filters.windowDays) onChangeWindowDays(next.windowDays);
      if (next.excludeBots !== filters.excludeBots) onToggleExcludeBots(next.excludeBots);
      if (next.tagStream !== filters.tagStream) setTagStream(next.tagStream);
      if (next.includePrereleases !== filters.includePrereleases) {
        setIncludePrereleases(next.includePrereleases);
      }
    },
    [filters, onChangeWindowDays, onToggleExcludeBots],
  );

  const analyticsQuery = useQuery({
    queryKey: ['analytics', repositoryId, filters],
    queryFn: () => shipTraceApi.getRepositoryAnalytics(repositoryId, filters),
  });

  const syncMutation = useMutation({
    mutationFn: () => shipTraceApi.syncRepository(repositoryId),
    onSuccess: async (data) => {
      setSyncMessage(formatSyncFeedback(data.syncSummary));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['analytics', repositoryId] }),
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['rate-limit'] }),
      ]);
    },
    onError: (err) => {
      setSyncMessage(err instanceof Error ? err.message : 'GitHub synchronization failed.');
    },
  });

  const intelMutation = useMutation({
    mutationFn: (params: {
      scope: 'header' | 'flow' | 'verification' | 'contributors' | 'all';
      force?: boolean;
    }) => shipTraceApi.refreshIntel(repositoryId, params.scope, Boolean(params.force)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['analytics', repositoryId] }),
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['rate-limit'] }),
      ]);
    },
    onError: (err) => {
      setSyncMessage(
        err instanceof Error ? err.message : 'Unable to refresh extended GitHub telemetry.',
      );
    },
  });

  const [attemptedScopes, setAttemptedScopes] = useState<Record<string, boolean>>({});

  const requestIntel = useCallback(
    (scope: 'header' | 'flow' | 'verification' | 'contributors' | 'all', force = false) => {
      const key = `${repositoryId}:${scope}`;
      if (!force && attemptedScopes[key]) {
        return;
      }
      setAttemptedScopes((prev) => ({ ...prev, [key]: true }));
      intelMutation.mutate({ scope, force });
    },
    [repositoryId, attemptedScopes, intelMutation],
  );

  if (analyticsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-36 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
        <div className="h-24 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
        <div className="grid gap-4 lg:grid-cols-[1.85fr_1fr]">
          <div className="h-72 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
          <div className="h-72 animate-pulse rounded-2xl border border-[var(--sp-border)] bg-[var(--sp-surface)]" />
        </div>
      </div>
    );
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <div role="alert" className="sp-tone-rose rounded-2xl border p-6 text-sm font-medium">
        Unable to load repository analytics:{' '}
        {analyticsQuery.error instanceof Error ? analyticsQuery.error.message : 'Unknown error'}
      </div>
    );
  }

  const data = analyticsQuery.data;
  const activeIntelScope = intelMutation.isPending ? intelMutation.variables?.scope : null;

  return (
    <div className="space-y-4">
      <WorkspaceTickerHeader
        data={data}
        activeTab={activeTab}
        onSelectTab={onChangeTab}
        filters={filters}
        onChangeFilters={handleChangeFilters}
        onBackToComparison={onBackToComparison}
        onSync={() => syncMutation.mutate()}
        isSyncing={syncMutation.isPending}
        onRefreshHeaderFootprint={() => requestIntel('header', true)}
        isRefreshingHeader={activeIntelScope === 'header'}
        syncMessage={syncMessage}
        onDismissSyncMessage={() => setSyncMessage(null)}
      />

      <div
        role="tabpanel"
        id={`workspace-panel-${activeTab}`}
        aria-labelledby={`workspace-tab-${activeTab}`}
      >
        {activeTab === 'overview' ? (
          <OverviewTab
            data={data}
            onInspectEvidence={setEvidenceSelection}
            onNavigateTab={onChangeTab}
            onRequestIntel={(scope) => requestIntel(scope, true)}
            isLoadingIntel={activeIntelScope === 'contributors' || activeIntelScope === 'flow'}
          />
        ) : null}

        {activeTab === 'code-flow' ? (
          <CodeFlowTab
            data={data}
            onInspectEvidence={setEvidenceSelection}
            onRequestOpenPrs={(force) => requestIntel('flow', force)}
            isLoadingOpenPrs={activeIntelScope === 'flow'}
          />
        ) : null}

        {activeTab === 'releases' ? (
          <ReleasesTab
            data={data}
            filters={filters}
            onChangeFilters={handleChangeFilters}
            onInspectEvidence={setEvidenceSelection}
          />
        ) : null}

        {activeTab === 'verification' ? (
          <VerificationTab
            data={data}
            onInspectEvidence={setEvidenceSelection}
            onRequestVerification={(force) => requestIntel('verification', force)}
            isLoadingVerification={activeIntelScope === 'verification'}
          />
        ) : null}

        {activeTab === 'contributors' ? (
          <ContributorsTab
            data={data}
            onRequestContributors={(force) => requestIntel('contributors', force)}
            isLoadingContributors={activeIntelScope === 'contributors'}
          />
        ) : null}

        {activeTab === 'governance' ? <GovernanceTab data={data} /> : null}
      </div>

      <EvidenceDrawer
        selection={evidenceSelection}
        pullRequests={data.evidence.pullRequests}
        releases={data.evidence.releases}
        onClose={() => setEvidenceSelection(null)}
      />
    </div>
  );
}
