import type {
  AnalyticsFilters,
  ExtendedRepoIntel,
  ObjectiveComparator,
  ObjectiveMetricKey,
  RateLimitInfo,
  ReleaseClassification,
  RepositoryAnalyticsResult,
  RepositoryListItem,
  RepositoryRecord,
  SyncSummary,
  WindowFilter,
} from '../types/api.ts';

export const WINDOW_OPTIONS: ReadonlyArray<{ value: WindowFilter; label: string }> = [
  { value: 30, label: '30d' },
  { value: 90, label: '90d' },
  { value: 180, label: '180d' },
  { value: 365, label: '365d' },
  { value: 'all', label: 'All' },
];

const API_BASE = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '') || '/api/v1';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ApiEnvelope<T> {
  ok?: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: unknown };
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const json: ApiEnvelope<T> | null = await response.json().catch(() => null);

  if (!response.ok || !json?.ok) {
    throw new ApiClientError(
      response.status,
      json?.error?.code ?? 'HTTP_ERROR',
      json?.error?.message ?? `Request failed with HTTP ${response.status}`,
      json?.error?.details,
    );
  }

  if (json.data === undefined) {
    throw new ApiClientError(
      response.status,
      'EMPTY_RESPONSE',
      `Response from ${path} did not include a data payload`,
    );
  }

  return json.data;
}

function buildFilterSearchParams(filters: Partial<AnalyticsFilters>): string {
  const params = new URLSearchParams();
  if (filters.windowDays !== undefined) params.set('windowDays', String(filters.windowDays));
  if (filters.excludeBots !== undefined) params.set('excludeBots', String(filters.excludeBots));
  if (filters.tagStream !== undefined) params.set('tagStream', filters.tagStream);
  if (filters.includePrereleases !== undefined) {
    params.set('includePrereleases', String(filters.includePrereleases));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const shipTraceApi = {
  getRateLimit: () => apiRequest<{ rateLimit: RateLimitInfo | null }>('/rate-limit'),

  listRepositories: (filters: Partial<AnalyticsFilters> = {}) =>
    apiRequest<{ repositories: RepositoryListItem[] }>(
      `/repositories${buildFilterSearchParams(filters)}`,
    ),

  registerRepository: (repository: string) =>
    apiRequest<{ repository: RepositoryRecord; syncSummary: SyncSummary | null }>('/repositories', {
      method: 'POST',
      body: JSON.stringify({ repository, syncOnCreate: true }),
    }),

  syncRepository: (repositoryId: string) =>
    apiRequest<{ syncSummary: SyncSummary }>(`/repositories/${repositoryId}/sync`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  refreshIntel: (
    repositoryId: string,
    scope: 'header' | 'flow' | 'verification' | 'contributors' | 'all',
    force = false,
  ) =>
    apiRequest<{
      repository: RepositoryRecord;
      extendedIntel: ExtendedRepoIntel;
      rateLimit: RateLimitInfo | null;
    }>(`/repositories/${repositoryId}/intel`, {
      method: 'POST',
      body: JSON.stringify({ scope, force }),
    }),

  deleteRepository: (repositoryId: string) =>
    apiRequest<{ deleted: boolean; id: string }>(`/repositories/${repositoryId}`, {
      method: 'DELETE',
    }),

  getRepositoryAnalytics: (repositoryId: string, filters: AnalyticsFilters) =>
    apiRequest<RepositoryAnalyticsResult>(
      `/repositories/${repositoryId}/analytics${buildFilterSearchParams(filters)}`,
    ),

  createObjective: (
    repositoryId: string,
    payload: {
      metricKey: ObjectiveMetricKey;
      label?: string;
      targetValue: number;
      comparator?: ObjectiveComparator;
      notes?: string;
    },
  ) =>
    apiRequest<{ objective: { id: string } }>(`/repositories/${repositoryId}/objectives`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateObjective: (
    repositoryId: string,
    objectiveId: string,
    payload: {
      label?: string;
      targetValue?: number;
      comparator?: ObjectiveComparator;
      notes?: string;
    },
  ) =>
    apiRequest<{ objective: { id: string } }>(
      `/repositories/${repositoryId}/objectives/${objectiveId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),

  deleteObjective: (repositoryId: string, objectiveId: string) =>
    apiRequest<{ deleted: boolean; id: string }>(
      `/repositories/${repositoryId}/objectives/${objectiveId}`,
      {
        method: 'DELETE',
      },
    ),

  upsertReleaseAnnotation: (
    repositoryId: string,
    githubReleaseId: number,
    payload: {
      classification: ReleaseClassification;
      note: string;
      updatedBy?: string;
    },
  ) =>
    apiRequest<{ annotation: { id: string } }>(
      `/repositories/${repositoryId}/releases/${githubReleaseId}/annotation`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  deleteReleaseAnnotation: (repositoryId: string, githubReleaseId: number) =>
    apiRequest<{ deleted: boolean; githubReleaseId: number }>(
      `/repositories/${repositoryId}/releases/${githubReleaseId}/annotation`,
      {
        method: 'DELETE',
      },
    ),
};
