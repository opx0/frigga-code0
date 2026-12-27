import { z } from 'zod';
import { MAX_ENRICHED_PRS } from '../domain/provenance.js';
import { computeMedian, roundTo } from '../domain/stats.js';
import {
  computeCycleTimeHours,
  extractLinkedPrNumbers,
  isBotAccount,
  isRevertPullRequest,
  parseTagStream,
} from '../domain/tagStream.js';
import type {
  CheckRunSummary,
  CiStatus,
  CommunityProfileFiles,
  ContributorSummary,
  ContributorsAndIssuesIntel,
  IntelSectionStatus,
  IssueSummaryItem,
  LanguageSlice,
  OpenPrQueueIntel,
  OpenPullRequestItem,
  PrEnrichmentInput,
  PullRequestInput,
  RateLimitInfo,
  ReleaseInput,
  VerificationIntel,
  WorkflowRunSummary,
  WorkflowSummary,
} from '../domain/types.js';
import { AppError } from '../errors/AppError.js';

interface ParsedRepoSlug {
  owner: string;
  name: string;
  fullName: string;
}

export interface GitHubRepoMetadata {
  owner: string;
  name: string;
  fullName: string;
  htmlUrl: string;
  description: string | null;
  defaultBranch: string;
  language: string | null;
  homepage: string | null;
  licenseName: string | null;
  topics: string[];
  starsCount: number | null;
  forksCount: number | null;
  openIssuesCount: number | null;
  sizeKb: number | null;
  isArchived: boolean;
  isFork: boolean;
  createdAtGh: string | null;
  pushedAtGh: string | null;
}

interface ConditionalResult<T> {
  notModified: boolean;
  etag: string | null;
  data: T;
  rateLimit: RateLimitInfo | null;
  complete: boolean;
  incompleteReason: string | null;
}

interface EnrichmentBatchResult {
  enriched: PrEnrichmentInput[];
  status: 'complete' | 'partial' | 'rate_limited';
  note: string | null;
  rateLimit: RateLimitInfo | null;
}

const VALID_SEGMENT = /^[a-zA-Z0-9_.-]+$/;

const ghUserSchema = z
  .object({
    login: z.string().nullish(),
    type: z.string().nullish(),
  })
  .nullish();

const ghRepoSchema = z.object({
  owner: z.object({ login: z.string().nullish() }).nullish(),
  name: z.string().nullish(),
  full_name: z.string().nullish(),
  html_url: z.string().nullish(),
  description: z.string().nullish(),
  default_branch: z.string().nullish(),
  language: z.string().nullish(),
  homepage: z.string().nullish(),
  license: z
    .object({
      spdx_id: z.string().nullish(),
      name: z.string().nullish(),
    })
    .nullish(),
  topics: z.array(z.unknown()).nullish(),
  stargazers_count: z.number().nullish(),
  forks_count: z.number().nullish(),
  open_issues_count: z.number().nullish(),
  size: z.number().nullish(),
  archived: z.boolean().nullish(),
  fork: z.boolean().nullish(),
  created_at: z.string().nullish(),
  pushed_at: z.string().nullish(),
});

const ghLanguagesSchema = z.record(z.string(), z.unknown());

const ghPullRequestItemSchema = z.object({
  number: z.number(),
  title: z.string().nullish(),
  state: z.string().nullish(),
  user: ghUserSchema,
  draft: z.boolean().nullish(),
  html_url: z.string().nullish(),
  created_at: z.string(),
  updated_at: z.string().nullish(),
  closed_at: z.string().nullish(),
  merged_at: z.string().nullish(),
  head: z.object({ sha: z.string().nullish(), ref: z.string().nullish() }).nullish(),
  base: z.object({ ref: z.string().nullish() }).nullish(),
  labels: z.array(z.unknown()).nullish(),
});

const ghReleaseItemSchema = z.object({
  id: z.number(),
  tag_name: z.string().nullish(),
  name: z.string().nullish(),
  body: z.string().nullish(),
  html_url: z.string().nullish(),
  author: z.object({ login: z.string().nullish() }).nullish(),
  draft: z.boolean().nullish(),
  prerelease: z.boolean().nullish(),
  created_at: z.string(),
  published_at: z.string().nullish(),
});

const ghPullRequestDetailSchema = z.object({
  head: z.object({ sha: z.string().nullish() }).nullish(),
  user: ghUserSchema,
  merged_by: ghUserSchema,
  additions: z.number().nullish(),
  deletions: z.number().nullish(),
  changed_files: z.number().nullish(),
  commits: z.number().nullish(),
  comments: z.number().nullish(),
  review_comments: z.number().nullish(),
});

const ghCheckRunSchema = z.object({
  name: z.string().nullish(),
  status: z.string().nullish(),
  conclusion: z.string().nullish(),
  html_url: z.string().nullish(),
});

const ghCheckRunsResponseSchema = z.object({
  check_runs: z.array(ghCheckRunSchema).nullish(),
});

const ghWorkflowsResponseSchema = z.object({
  workflows: z
    .array(
      z.object({
        id: z.number(),
        name: z.string().nullish(),
        state: z.string().nullish(),
        path: z.string().nullish(),
        html_url: z.string().nullish(),
      }),
    )
    .nullish(),
});

const ghWorkflowRunsResponseSchema = z.object({
  workflow_runs: z
    .array(
      z.object({
        id: z.number(),
        name: z.string().nullish(),
        status: z.string().nullish(),
        conclusion: z.string().nullish(),
        run_started_at: z.string().nullish(),
        created_at: z.string().nullish(),
        updated_at: z.string().nullish(),
        html_url: z.string().nullish(),
      }),
    )
    .nullish(),
});

const ghCommunityProfileSchema = z.object({
  health_percentage: z.number().nullish(),
  files: z
    .object({
      readme: z.unknown(),
      license: z.unknown(),
      contributing: z.unknown(),
      code_of_conduct: z.unknown(),
      security_policy: z.unknown(),
      issue_template: z.unknown(),
      pull_request_template: z.unknown(),
    })
    .nullish(),
});

const ghBranchSchema = z.object({
  protected: z.boolean().nullish(),
});

const ghContributorItemSchema = z.object({
  login: z.string().nullish(),
  avatar_url: z.string().nullish(),
  html_url: z.string().nullish(),
  contributions: z.number().nullish(),
  type: z.string().nullish(),
});

const ghParticipationSchema = z.object({
  all: z.array(z.number()).nullish(),
  owner: z.array(z.number()).nullish(),
});

const ghIssueItemSchema = z.object({
  number: z.number(),
  title: z.string().nullish(),
  user: z.object({ login: z.string().nullish() }).nullish(),
  created_at: z.string(),
  closed_at: z.string().nullish(),
  labels: z.array(z.unknown()).nullish(),
  comments: z.number().nullish(),
  html_url: z.string().nullish(),
  pull_request: z.unknown().optional(),
});

const ghRateLimitSchema = z.object({
  resources: z
    .object({
      core: z
        .object({
          limit: z.number(),
          remaining: z.number(),
          used: z.number(),
          reset: z.number(),
        })
        .nullish(),
    })
    .nullish(),
});

function repoPath(owner: string, repo: string, suffix = ''): string {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${suffix}`;
}

function isRateLimitedError(err: unknown): err is AppError {
  return err instanceof AppError && err.code === 'GITHUB_RATE_LIMITED';
}

function extractLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const labels: string[] = [];
  for (const item of raw) {
    if (typeof item === 'object' && item !== null && 'name' in item) {
      const name = item.name;
      if (typeof name === 'string') {
        labels.push(name);
      }
    }
  }
  return labels;
}

function computeAgeDays(iso: string, nowMs: number): number {
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? roundTo(Math.max(0, (nowMs - ms) / 86_400_000), 1) : 0;
}

export function parseGitHubRepoIdentifier(rawInput: string): ParsedRepoSlug {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw AppError.badRequest('Repository identifier cannot be empty.');
  }

  let pathPart = trimmed;
  if (/^https?:\/\//i.test(trimmed) || /^github\.com\//i.test(trimmed)) {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(withScheme);
    } catch {
      throw AppError.badRequest('Invalid GitHub repository URL.');
    }
    if (!/^(www\.)?github\.com$/i.test(parsedUrl.hostname)) {
      throw AppError.badRequest('Only github.com public repositories are supported.');
    }
    pathPart = parsedUrl.pathname.replace(/^\/+/, '');
  }

  pathPart = pathPart.replace(/\/+$/, '').replace(/\.git$/i, '');
  const segments = pathPart.split('/').filter(Boolean);
  const [owner, name] = segments;
  if (!owner || !name) {
    throw AppError.badRequest('Expected repository format "owner/repo" or a github.com URL.');
  }

  if (
    !VALID_SEGMENT.test(owner) ||
    !VALID_SEGMENT.test(name) ||
    owner === '.' ||
    owner === '..' ||
    name === '.' ||
    name === '..'
  ) {
    throw AppError.badRequest('Repository owner and name contain unsupported characters.');
  }

  return {
    owner,
    name,
    fullName: `${owner}/${name}`.toLowerCase(),
  };
}

function parseIntHeader(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractRateLimitFromHeaders(headers: Headers): RateLimitInfo | null {
  const limit = parseIntHeader(headers.get('x-ratelimit-limit'));
  const remaining = parseIntHeader(headers.get('x-ratelimit-remaining'));
  const used = parseIntHeader(headers.get('x-ratelimit-used'));
  const resetEpoch = parseIntHeader(headers.get('x-ratelimit-reset'));
  const resource = headers.get('x-ratelimit-resource');

  if (limit === null && remaining === null && resetEpoch === null) {
    return null;
  }

  return {
    limit,
    remaining,
    used,
    resetAt: resetEpoch !== null ? new Date(resetEpoch * 1000) : null,
    resource,
    lastCheckedAt: new Date(),
  };
}

function summarizeCheckRuns(rawRuns: Array<z.infer<typeof ghCheckRunSchema>>): {
  ciStatus: CiStatus;
  ciTotalCount: number;
  ciPassedCount: number;
  ciFailedCount: number;
  ciPendingCount: number;
  checkRuns: CheckRunSummary[];
} {
  if (rawRuns.length === 0) {
    return {
      ciStatus: 'none',
      ciTotalCount: 0,
      ciPassedCount: 0,
      ciFailedCount: 0,
      ciPendingCount: 0,
      checkRuns: [],
    };
  }

  let ciPassedCount = 0;
  let ciFailedCount = 0;
  let ciPendingCount = 0;

  const checkRuns: CheckRunSummary[] = rawRuns.slice(0, 30).map((run) => {
    const status = run.status ?? 'unknown';
    const conclusion = run.conclusion ?? null;

    if (status !== 'completed') {
      ciPendingCount += 1;
    } else if (
      conclusion === 'failure' ||
      conclusion === 'timed_out' ||
      conclusion === 'action_required' ||
      conclusion === 'startup_failure'
    ) {
      ciFailedCount += 1;
    } else if (conclusion === 'success') {
      ciPassedCount += 1;
    }

    return {
      name: run.name ?? 'unnamed-check',
      status,
      conclusion,
      htmlUrl: run.html_url ?? null,
    };
  });

  let ciStatus: CiStatus = 'neutral';
  if (ciFailedCount > 0) {
    ciStatus = 'fail';
  } else if (ciPendingCount > 0) {
    ciStatus = 'pending';
  } else if (ciPassedCount > 0) {
    ciStatus = 'pass';
  }

  return {
    ciStatus,
    ciTotalCount: rawRuns.length,
    ciPassedCount,
    ciFailedCount,
    ciPendingCount,
    checkRuns,
  };
}

function hasNextPage(linkHeader: string | null): boolean {
  if (!linkHeader) return false;
  return /<[^>]+>;\s*rel="next"/i.test(linkHeader);
}

function createIntelStepRunner() {
  let status: IntelSectionStatus = 'ok';
  const notes: string[] = [];

  const runGuardedStep = async (
    fn: () => Promise<void>,
    onError?: (err: unknown) => { partial?: boolean; note?: string } | void,
  ): Promise<void> => {
    if (status === 'rate_limited') {
      return;
    }
    try {
      await fn();
    } catch (err) {
      if (isRateLimitedError(err)) {
        status = 'rate_limited';
        notes.push(err.message);
        return;
      }
      const outcome = onError?.(err);
      if (outcome?.partial) {
        status = 'partial';
      }
      if (outcome?.note) {
        notes.push(outcome.note);
      }
    }
  };

  return {
    runGuardedStep,
    getStatus: (): IntelSectionStatus => status,
    getErrorNote: (): string | null => (notes.length > 0 ? notes.join(' ') : null),
  };
}

export class GitHubAdapterService {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;
  private latestRateLimit: RateLimitInfo | null = null;

  constructor(options?: { baseUrl?: string; token?: string; fetchImpl?: typeof fetch }) {
    this.baseUrl = (options?.baseUrl ?? 'https://api.github.com').replace(/\/+$/, '');
    this.token = options?.token ?? '';
    this.fetchFn = options?.fetchImpl ?? fetch;
  }

  getLastObservedRateLimit(): RateLimitInfo | null {
    return this.latestRateLimit;
  }

  private buildHeaders(etag?: string | null): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'ShipTrace-Delivery-Intelligence',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }
    if (etag) {
      headers['If-None-Match'] = etag;
    }
    return headers;
  }

  private async requestJson<T>(
    path: string,
    schema: z.ZodType<T>,
    etag?: string | null,
  ): Promise<{
    notModified: boolean;
    status: number;
    etag: string | null;
    link: string | null;
    rateLimit: RateLimitInfo | null;
    body: T | null;
  }> {
    const url = `${this.baseUrl}${path}`;
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: this.buildHeaders(etag),
      });
    } catch (err) {
      throw AppError.upstreamError(
        `Unable to reach GitHub API: ${err instanceof Error ? err.message : 'network error'}`,
      );
    }

    const rateLimit = extractRateLimitFromHeaders(response.headers);
    if (rateLimit) {
      this.latestRateLimit = rateLimit;
    }

    const responseEtag = response.headers.get('etag');
    const link = response.headers.get('link');

    if (response.status === 304) {
      return {
        notModified: true,
        status: 304,
        etag: responseEtag ?? etag ?? null,
        link,
        rateLimit,
        body: null,
      };
    }

    if (response.status === 404) {
      throw AppError.notFound('GitHub repository or resource was not found (must be public).');
    }

    if (response.status === 403 || response.status === 429) {
      const text = await response.text().catch(() => '');
      const remainingZero = response.headers.get('x-ratelimit-remaining') === '0';
      if (response.status === 429 || remainingZero || /rate limit/i.test(text)) {
        const resetLabel =
          rateLimit?.resetAt instanceof Date
            ? rateLimit.resetAt.toISOString()
            : rateLimit?.resetAt
              ? String(rateLimit.resetAt)
              : 'shortly';
        throw AppError.rateLimited(
          `GitHub API rate limit exceeded. Quota resets at ${resetLabel}.`,
          { rateLimit },
        );
      }
      throw AppError.upstreamError(`GitHub API denied request (HTTP ${response.status}).`);
    }

    if (!response.ok) {
      throw AppError.upstreamError(`GitHub API returned HTTP ${response.status}.`);
    }

    const raw: unknown = await response.json();
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      throw AppError.upstreamError(`Unexpected GitHub API payload for ${path}.`);
    }

    return {
      notModified: false,
      status: response.status,
      etag: responseEtag,
      link,
      rateLimit,
      body: parsed.data,
    };
  }

  private async fetchPaginatedList<TRaw, TOut>(options: {
    buildPath: (page: number) => string;
    itemSchema: z.ZodType<TRaw>;
    mapItem: (item: TRaw) => TOut;
    etag?: string | null;
    maxPages: number;
    minRemainingToContinue?: number;
  }): Promise<ConditionalResult<TOut[]>> {
    const arraySchema = z.array(options.itemSchema);
    const collected: TOut[] = [];
    let firstPageEtag: string | null = options.etag ?? null;
    let latestRl: RateLimitInfo | null = null;
    let complete = true;
    let incompleteReason: string | null = null;

    for (let page = 1; page <= options.maxPages; page += 1) {
      const res = await this.requestJson(
        options.buildPath(page),
        arraySchema,
        page === 1 ? options.etag : undefined,
      );
      latestRl = res.rateLimit ?? latestRl;

      if (page === 1 && res.notModified) {
        return {
          notModified: true,
          etag: res.etag,
          data: [],
          rateLimit: latestRl,
          complete: true,
          incompleteReason: null,
        };
      }

      if (page === 1) {
        firstPageEtag = res.etag;
      }

      const items = res.body ?? [];
      for (const item of items) {
        collected.push(options.mapItem(item));
      }

      if (items.length < 100 || !hasNextPage(res.link)) {
        break;
      }
      if (
        options.minRemainingToContinue !== undefined &&
        latestRl?.remaining !== null &&
        latestRl?.remaining !== undefined &&
        latestRl.remaining < options.minRemainingToContinue
      ) {
        complete = false;
        incompleteReason = `GitHub quota stopped pagination after page ${page} with ${latestRl.remaining} requests remaining`;
        break;
      }
      if (page === options.maxPages) {
        complete = false;
        incompleteReason = `Pagination stopped at the ${options.maxPages}-page limit with more pages available`;
        break;
      }
    }

    return {
      notModified: false,
      etag: complete ? firstPageEtag : null,
      data: collected,
      rateLimit: latestRl,
      complete,
      incompleteReason,
    };
  }

  async fetchRepositoryMetadata(
    owner: string,
    repo: string,
    etag?: string | null,
  ): Promise<ConditionalResult<GitHubRepoMetadata | null>> {
    const res = await this.requestJson(repoPath(owner, repo), ghRepoSchema, etag);

    if (res.notModified || !res.body) {
      return {
        notModified: true,
        etag: res.etag,
        data: null,
        rateLimit: res.rateLimit,
        complete: true,
        incompleteReason: null,
      };
    }

    const body = res.body;
    const resolvedOwner = body.owner?.login ?? owner;
    const resolvedName = body.name ?? repo;
    const rawLicense =
      body.license?.spdx_id && body.license.spdx_id !== 'NOASSERTION'
        ? body.license.spdx_id
        : (body.license?.name ?? null);
    const homepageTrimmed = body.homepage?.trim() ?? '';

    return {
      notModified: false,
      etag: res.etag,
      rateLimit: res.rateLimit,
      complete: true,
      incompleteReason: null,
      data: {
        owner: resolvedOwner,
        name: resolvedName,
        fullName: (body.full_name ?? `${resolvedOwner}/${resolvedName}`).toLowerCase(),
        htmlUrl: body.html_url ?? `https://github.com/${resolvedOwner}/${resolvedName}`,
        description: body.description ?? null,
        defaultBranch: body.default_branch ?? 'main',
        language: body.language ?? null,
        homepage: homepageTrimmed || null,
        licenseName: rawLicense,
        topics: (body.topics ?? [])
          .filter((t): t is string => typeof t === 'string')
          .slice(0, 12),
        starsCount: body.stargazers_count ?? null,
        forksCount: body.forks_count ?? null,
        openIssuesCount: body.open_issues_count ?? null,
        sizeKb: body.size ?? null,
        isArchived: Boolean(body.archived),
        isFork: Boolean(body.fork),
        createdAtGh: body.created_at ?? null,
        pushedAtGh: body.pushed_at ?? null,
      },
    };
  }

  async fetchLanguages(owner: string, repo: string): Promise<{
    languages: LanguageSlice[];
    rateLimit: RateLimitInfo | null;
  }> {
    try {
      const res = await this.requestJson(repoPath(owner, repo, '/languages'), ghLanguagesSchema);
      const entries = Object.entries(res.body ?? {}).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0,
      );
      const totalBytes = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
      const languages: LanguageSlice[] =
        totalBytes > 0
          ? entries
              .sort((a, b) => b[1] - a[1])
              .map(([name, bytes]) => ({
                name,
                bytes,
                pct: roundTo((bytes / totalBytes) * 100, 1),
              }))
          : [];
      return { languages, rateLimit: res.rateLimit };
    } catch (err) {
      if (isRateLimitedError(err)) {
        throw err;
      }
      return { languages: [], rateLimit: this.latestRateLimit };
    }
  }

  async fetchClosedPullRequests(
    owner: string,
    repo: string,
    etag?: string | null,
    maxPages = 2,
  ): Promise<ConditionalResult<PullRequestInput[]>> {
    return this.fetchPaginatedList({
      buildPath: (page) =>
        repoPath(
          owner,
          repo,
          `/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`,
        ),
      itemSchema: ghPullRequestItemSchema,
      etag,
      maxPages,
      minRemainingToContinue: 5,
      mapItem: (item) => {
        const authorLogin = item.user?.login ?? 'ghost';
        const authorType = item.user?.type ?? 'User';
        const title = item.title ?? '';
        const headRef = item.head?.ref ?? null;
        const labels = extractLabels(item.labels);
        const mergedAtStr = item.merged_at ?? null;

        return {
          number: item.number,
          title,
          state: item.state === 'open' ? 'open' : 'closed',
          authorLogin,
          authorType,
          isBot: isBotAccount(authorLogin, authorType),
          htmlUrl: item.html_url ?? '',
          createdAtGh: item.created_at,
          updatedAtGh: item.updated_at ?? null,
          closedAtGh: item.closed_at ?? null,
          mergedAtGh: mergedAtStr,
          headSha: item.head?.sha ?? null,
          baseRef: item.base?.ref ?? null,
          headRef,
          labels,
          cycleTimeHours: computeCycleTimeHours(item.created_at, mergedAtStr),
          isRevertHeuristic: isRevertPullRequest(title, headRef, labels),
          linkedPrNumbers: extractLinkedPrNumbers(title),
        };
      },
    });
  }

  async fetchReleases(
    owner: string,
    repo: string,
    etag?: string | null,
    maxPages = 1,
  ): Promise<ConditionalResult<ReleaseInput[]>> {
    return this.fetchPaginatedList({
      buildPath: (page) => repoPath(owner, repo, `/releases?per_page=100&page=${page}`),
      itemSchema: ghReleaseItemSchema,
      etag,
      maxPages,
      mapItem: (item) => {
        const tagName = item.tag_name ?? '';
        return {
          githubReleaseId: item.id,
          tagName,
          tagStream: parseTagStream(tagName),
          name: item.name ?? null,
          body: item.body ?? '',
          htmlUrl: item.html_url ?? '',
          authorLogin: item.author?.login ?? null,
          draft: Boolean(item.draft),
          prerelease: Boolean(item.prerelease),
          createdAtGh: item.created_at,
          publishedAtGh: item.published_at ?? null,
        };
      },
    });
  }

  async enrichMergedPullRequests(
    owner: string,
    repo: string,
    targets: Array<{ number: number; headSha?: string | null }>,
  ): Promise<EnrichmentBatchResult> {
    const bounded = targets.slice(0, MAX_ENRICHED_PRS);
    const enriched: PrEnrichmentInput[] = [];
    let latestRl: RateLimitInfo | null = this.latestRateLimit;

    for (const target of bounded) {
      let detailBody: z.infer<typeof ghPullRequestDetailSchema> | null = null;
      try {
        const detailRes = await this.requestJson(
          repoPath(owner, repo, `/pulls/${target.number}`),
          ghPullRequestDetailSchema,
        );
        latestRl = detailRes.rateLimit ?? latestRl;
        detailBody = detailRes.body;
      } catch (err) {
        if (isRateLimitedError(err)) {
          return {
            enriched,
            status: 'rate_limited',
            note: `Enriched ${enriched.length}/${bounded.length} PRs before GitHub rate limit was reached.`,
            rateLimit: latestRl,
          };
        }
        return {
          enriched,
          status: 'partial',
          note: `Enriched ${enriched.length}/${bounded.length} PRs; stopped on PR #${target.number}: ${err instanceof Error ? err.message : 'unknown error'}`,
          rateLimit: latestRl,
        };
      }

      if (!detailBody) {
        continue;
      }

      const headSha = detailBody.head?.sha ?? target.headSha ?? null;
      const mergedByObj = (detailBody.merged_by ?? null) as Record<string, unknown> | null;
      const mergedByLogin =
        mergedByObj?.login != null ? String(mergedByObj.login) : null;
      const prUserObj = (detailBody.user ?? null) as Record<string, unknown> | null;
      const prAuthorLogin =
        prUserObj?.login != null ? String(prUserObj.login) : null;
      const isSelfMerged =
        mergedByLogin !== null && prAuthorLogin !== null
          ? mergedByLogin.toLowerCase() === prAuthorLogin.toLowerCase()
          : null;
      const commentsCount =
        typeof detailBody.comments === 'number' ? detailBody.comments : null;
      const reviewCommentsCount =
        typeof detailBody.review_comments === 'number' ? detailBody.review_comments : null;
      let ciSummary = summarizeCheckRuns([]);
      let fetchStatus: 'complete' | 'partial' = 'complete';
      let errorNote: string | null = null;

      const buildEnrichmentEntry = (
        status: 'complete' | 'partial',
        note: string | null,
      ): PrEnrichmentInput => ({
        prNumber: target.number,
        headSha,
        additions: detailBody.additions ?? 0,
        deletions: detailBody.deletions ?? 0,
        changedFiles: detailBody.changed_files ?? 0,
        commitsCount: detailBody.commits ?? null,
        mergedByLogin,
        isSelfMerged,
        commentsCount,
        reviewCommentsCount,
        ...ciSummary,
        fetchStatus: status,
        errorNote: note,
        enrichedAt: new Date(),
      });

      if (headSha) {
        try {
          const checkRes = await this.requestJson(
            repoPath(owner, repo, `/commits/${encodeURIComponent(headSha)}/check-runs?per_page=30`),
            ghCheckRunsResponseSchema,
          );
          latestRl = checkRes.rateLimit ?? latestRl;
          ciSummary = summarizeCheckRuns(checkRes.body?.check_runs ?? []);
        } catch (err) {
          if (isRateLimitedError(err)) {
            enriched.push(
              buildEnrichmentEntry(
                'partial',
                'GitHub rate limit reached during CI check-run lookup.',
              ),
            );
            return {
              enriched,
              status: 'rate_limited',
              note: `Enriched ${enriched.length}/${bounded.length} PRs before GitHub rate limit was reached during CI check-run lookup.`,
              rateLimit: latestRl,
            };
          }
          fetchStatus = 'partial';
          errorNote = err instanceof Error ? err.message : 'Check-run fetch failed';
        }
      }

      enriched.push(buildEnrichmentEntry(fetchStatus, errorNote));
    }

    return {
      enriched,
      status: 'complete',
      note: null,
      rateLimit: latestRl,
    };
  }

  async fetchOpenPullRequestsIntel(
    owner: string,
    repo: string,
  ): Promise<{ intel: OpenPrQueueIntel; rateLimit: RateLimitInfo | null }> {
    const now = new Date();
    const nowMs = now.getTime();
    try {
      const res = await this.requestJson(
        repoPath(owner, repo, '/pulls?state=open&sort=updated&direction=asc&per_page=50'),
        z.array(ghPullRequestItemSchema),
      );
      const rawItems = res.body ?? [];
      const items: OpenPullRequestItem[] = rawItems.map((item) => {
        const authorLogin = item.user?.login ?? 'ghost';
        const authorType = item.user?.type ?? 'User';
        const createdAtGh = item.created_at;
        const updatedAtGh = item.updated_at ?? createdAtGh;

        return {
          number: item.number,
          title: item.title ?? '',
          authorLogin,
          isBot: isBotAccount(authorLogin, authorType),
          draft: Boolean(item.draft),
          createdAtGh,
          updatedAtGh,
          ageDays: computeAgeDays(createdAtGh, nowMs),
          labels: extractLabels(item.labels),
          htmlUrl: item.html_url ?? '',
        };
      });

      const draftCount = items.filter((i) => i.draft).length;
      const readyCount = items.length - draftCount;
      const staleCount = items.filter((i) => {
        const updMs = new Date(i.updatedAtGh).getTime();
        return Number.isFinite(updMs) && (nowMs - updMs) / 86_400_000 >= 14;
      }).length;
      const medianAge = computeMedian(items.map((i) => i.ageDays));

      return {
        rateLimit: res.rateLimit,
        intel: {
          fetchedAt: now.toISOString(),
          status: 'ok',
          errorNote: null,
          totalOpenSampled: items.length,
          draftCount,
          readyCount,
          medianAgeDays: medianAge !== null ? roundTo(medianAge, 1) : null,
          staleCount,
          items,
        },
      };
    } catch (err) {
      return {
        rateLimit: this.latestRateLimit,
        intel: {
          fetchedAt: now.toISOString(),
          status: isRateLimitedError(err) ? 'rate_limited' : 'unavailable',
          errorNote: err instanceof Error ? err.message : 'Unable to fetch open PRs.',
          totalOpenSampled: 0,
          draftCount: 0,
          readyCount: 0,
          medianAgeDays: null,
          staleCount: 0,
          items: [],
        },
      };
    }
  }

  async fetchVerificationIntel(
    owner: string,
    repo: string,
    defaultBranch: string,
    isFork: boolean,
  ): Promise<{ intel: VerificationIntel; rateLimit: RateLimitInfo | null }> {
    const now = new Date();
    const runner = createIntelStepRunner();

    let workflows: WorkflowSummary[] = [];
    let recentRuns: WorkflowRunSummary[] = [];
    let passRatePct: number | null = null;
    let medianDurationSec: number | null = null;

    await runner.runGuardedStep(
      async () => {
        const wfRes = await this.requestJson(
          repoPath(owner, repo, '/actions/workflows?per_page=20'),
          ghWorkflowsResponseSchema,
        );
        workflows = (wfRes.body?.workflows ?? []).map((wf) => ({
          id: wf.id,
          name: wf.name ?? 'Workflow',
          state: wf.state ?? 'active',
          path: wf.path ?? '',
          htmlUrl: wf.html_url ?? '',
        }));
      },
      (err) => {
        if (!(err instanceof AppError && err.statusCode === 404)) {
          return { partial: true, note: 'Workflows endpoint unavailable.' };
        }
      },
    );

    await runner.runGuardedStep(
      async () => {
        const runsRes = await this.requestJson(
          repoPath(owner, repo, '/actions/runs?per_page=25'),
          ghWorkflowRunsResponseSchema,
        );
        recentRuns = (runsRes.body?.workflow_runs ?? []).slice(0, 15).map((run) => {
          const startedAt = run.run_started_at ?? run.created_at;
          const updatedAt = run.updated_at;
          let durationSec: number | null = null;
          if (startedAt && updatedAt && run.status === 'completed') {
            const diffSec = Math.round(
              (new Date(updatedAt).getTime() - new Date(startedAt).getTime()) / 1000,
            );
            if (Number.isFinite(diffSec) && diffSec >= 0) {
              durationSec = diffSec;
            }
          }
          return {
            id: run.id,
            name: run.name ?? 'CI Run',
            status: run.status ?? 'unknown',
            conclusion: run.conclusion ?? null,
            durationSec,
            createdAtGh: run.created_at ?? now.toISOString(),
            htmlUrl: run.html_url ?? '',
          };
        });

        const completedRuns = recentRuns.filter(
          (r) =>
            r.status === 'completed' &&
            (r.conclusion === 'success' ||
              r.conclusion === 'failure' ||
              r.conclusion === 'timed_out'),
        );
        if (completedRuns.length > 0) {
          const passed = completedRuns.filter((r) => r.conclusion === 'success').length;
          passRatePct = roundTo((passed / completedRuns.length) * 100, 1);
        }
        const durations = recentRuns
          .map((r) => r.durationSec)
          .filter((d): d is number => d !== null);
        const medDur = computeMedian(durations);
        medianDurationSec = medDur !== null ? Math.round(medDur) : null;
      },
      () => ({ partial: true }),
    );

    let communityProfile: VerificationIntel['communityProfile'] = isFork
      ? { status: 'fork_na', healthPercentage: null, files: null }
      : { status: 'unavailable', healthPercentage: null, files: null };

    if (!isFork) {
      await runner.runGuardedStep(async () => {
        const cpRes = await this.requestJson(
          repoPath(owner, repo, '/community/profile'),
          ghCommunityProfileSchema,
        );
        const filesObj = cpRes.body?.files;
        const files: CommunityProfileFiles = {
          readme: Boolean(filesObj?.readme),
          license: Boolean(filesObj?.license),
          contributing: Boolean(filesObj?.contributing),
          codeOfConduct: Boolean(filesObj?.code_of_conduct),
          security: Boolean(filesObj?.security_policy),
          issueTemplate: Boolean(filesObj?.issue_template),
          prTemplate: Boolean(filesObj?.pull_request_template),
        };
        communityProfile = {
          status: 'available',
          healthPercentage: cpRes.body?.health_percentage ?? null,
          files,
        };
      });
    }

    let codeowners: VerificationIntel['codeowners'] = { present: null, path: null };
    await runner.runGuardedStep(async () => {
      const candidatePaths = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'];
      let foundPath: string | null = null;
      for (const candidate of candidatePaths) {
        try {
          await this.requestJson(repoPath(owner, repo, `/contents/${candidate}`), z.unknown());
          foundPath = candidate;
          break;
        } catch (err) {
          if (isRateLimitedError(err)) {
            throw err;
          }
        }
      }
      codeowners = { present: Boolean(foundPath), path: foundPath };
    });

    let branchProtection: VerificationIntel['branchProtection'] = {
      status: 'requires_maintainer_scope',
      defaultBranchProtected: null,
      note: 'Detailed branch rules require maintainer permissions; public API exposes protection flag only when available.',
    };
    await runner.runGuardedStep(async () => {
      const brRes = await this.requestJson(
        repoPath(owner, repo, `/branches/${encodeURIComponent(defaultBranch)}`),
        ghBranchSchema,
      );
      if (typeof brRes.body?.protected === 'boolean') {
        branchProtection = {
          status: 'exposed',
          defaultBranchProtected: brRes.body.protected,
          note: brRes.body.protected
            ? `Default branch "${defaultBranch}" reports branch protection enabled (detailed rules require maintainer scope).`
            : `Default branch "${defaultBranch}" reports unprotected in public branch metadata.`,
        };
      }
    });

    return {
      rateLimit: this.latestRateLimit,
      intel: {
        fetchedAt: now.toISOString(),
        status: runner.getStatus(),
        errorNote: runner.getErrorNote(),
        workflows,
        workflowRuns: {
          totalChecked: recentRuns.length,
          passRatePct,
          medianDurationSec,
          recentRuns,
        },
        communityProfile,
        codeowners,
        branchProtection,
      },
    };
  }

  async fetchContributorsAndIssuesIntel(
    owner: string,
    repo: string,
  ): Promise<{ intel: ContributorsAndIssuesIntel; rateLimit: RateLimitInfo | null }> {
    const now = new Date();
    const nowMs = now.getTime();
    const runner = createIntelStepRunner();

    let contributors: ContributorSummary[] = [];
    let top1SharePct: number | null = null;
    let top3SharePct: number | null = null;
    let sampledContributorsCount = 0;

    await runner.runGuardedStep(
      async () => {
        const contribRes = await this.requestJson(
          repoPath(owner, repo, '/contributors?per_page=30'),
          z.array(ghContributorItemSchema),
        );
        const raw = (contribRes.body ?? []).filter(
          (c): c is typeof c & { contributions: number } =>
            typeof c.contributions === 'number' && c.contributions > 0,
        );
        sampledContributorsCount = raw.length;
        const totalContribs = raw.reduce((sum, c) => sum + c.contributions, 0);
        if (totalContribs > 0) {
          const ranked = raw.slice().sort((a, b) => b.contributions - a.contributions);
          contributors = ranked.slice(0, 10).map((c) => ({
            login: c.login ?? 'anonymous',
            avatarUrl: c.avatar_url ?? null,
            htmlUrl: c.html_url ?? '',
            contributions: c.contributions,
            sharePct: roundTo((c.contributions / totalContribs) * 100, 1),
            type: c.type ?? 'User',
          }));
          top1SharePct = contributors[0]?.sharePct ?? null;
          const top3Sum = contributors.slice(0, 3).reduce((s, c) => s + c.contributions, 0);
          top3SharePct = roundTo((top3Sum / totalContribs) * 100, 1);
        }
      },
      () => ({ partial: true, note: 'Contributors data unavailable.' }),
    );

    // GitHub /stats/code_frequency returns HTTP 422 on >=10k-commit repos; /stats/participation avoids that limit.
    let participation: ContributorsAndIssuesIntel['participation'] = {
      status: 'unavailable',
      all52w: [],
      owner52w: [],
      community52w: [],
      ownerTotal: 0,
      communityTotal: 0,
      ownerSharePct: null,
    };
    await runner.runGuardedStep(async () => {
      const partRes = await this.requestJson(
        repoPath(owner, repo, '/stats/participation'),
        ghParticipationSchema,
      );
      if (partRes.status === 202 || !Array.isArray(partRes.body?.all)) {
        participation = { ...participation, status: 'computing' };
      } else {
        const all52w = partRes.body.all;
        const owner52w = Array.isArray(partRes.body.owner)
          ? partRes.body.owner
          : all52w.map(() => 0);
        const community52w = all52w.map((total, idx) =>
          Math.max(0, total - (owner52w[idx] ?? 0)),
        );
        const ownerTotal = owner52w.reduce((s, n) => s + n, 0);
        const communityTotal = community52w.reduce((s, n) => s + n, 0);
        const total52 = ownerTotal + communityTotal;
        participation = {
          status: 'available',
          all52w,
          owner52w,
          community52w,
          ownerTotal,
          communityTotal,
          ownerSharePct: total52 > 0 ? roundTo((ownerTotal / total52) * 100, 1) : null,
        };
      }
    });

    let issues: ContributorsAndIssuesIntel['issues'] = {
      openSampledCount: 0,
      closedRecentCount: 0,
      bugOpenCount: 0,
      bugPct: null,
      medianCloseHours: null,
      untriagedOldest: [],
    };
    await runner.runGuardedStep(
      async () => {
        const issueListSchema = z.array(ghIssueItemSchema);
        const [openRes, closedRes] = await Promise.all([
          this.requestJson(
            repoPath(owner, repo, '/issues?state=open&sort=created&direction=asc&per_page=40'),
            issueListSchema,
          ),
          this.requestJson(
            repoPath(owner, repo, '/issues?state=closed&sort=updated&direction=desc&per_page=40'),
            issueListSchema,
          ),
        ]);

        // GitHub /issues mixes pull requests into issue responses, so drop entries with pull_request.
        const openIssues = (openRes.body ?? []).filter((item) => item.pull_request === undefined);
        const closedIssues = (closedRes.body ?? []).filter(
          (item) => item.pull_request === undefined,
        );

        const bugOpenCount = openIssues.filter((item) =>
          extractLabels(item.labels).some((lbl) => /bug|defect|regression/i.test(lbl)),
        ).length;

        const closeDurationsHours = closedIssues
          .map((item) => computeCycleTimeHours(item.created_at, item.closed_at ?? null))
          .filter((h): h is number => h !== null);
        const medClose = computeMedian(closeDurationsHours);

        const untriagedCandidates = openIssues.filter(
          (item) => extractLabels(item.labels).length === 0,
        );
        const oldestSource =
          untriagedCandidates.length > 0
            ? untriagedCandidates.slice(0, 8)
            : openIssues.slice(0, 8);

        const untriagedOldest: IssueSummaryItem[] = oldestSource.map((item) => ({
          number: item.number,
          title: item.title ?? '',
          authorLogin: item.user?.login ?? 'ghost',
          createdAtGh: item.created_at,
          ageDays: computeAgeDays(item.created_at, nowMs),
          labels: extractLabels(item.labels),
          commentsCount: item.comments ?? 0,
          htmlUrl: item.html_url ?? '',
        }));

        issues = {
          openSampledCount: openIssues.length,
          closedRecentCount: closedIssues.length,
          bugOpenCount,
          bugPct:
            openIssues.length > 0 ? roundTo((bugOpenCount / openIssues.length) * 100, 1) : null,
          medianCloseHours: medClose !== null ? roundTo(medClose, 1) : null,
          untriagedOldest,
        };
      },
      () => ({ partial: true }),
    );

    return {
      rateLimit: this.latestRateLimit,
      intel: {
        fetchedAt: now.toISOString(),
        status: runner.getStatus(),
        errorNote: runner.getErrorNote(),
        contributors,
        top1SharePct,
        top3SharePct,
        sampledContributorsCount,
        participation,
        issues,
      },
    };
  }

  async fetchGlobalRateLimit(): Promise<RateLimitInfo | null> {
    try {
      const res = await this.requestJson('/rate_limit', ghRateLimitSchema);
      const core = res.body?.resources?.core;
      if (core) {
        const info: RateLimitInfo = {
          limit: core.limit,
          remaining: core.remaining,
          used: core.used,
          resetAt: new Date(core.reset * 1000),
          resource: 'core',
          lastCheckedAt: new Date(),
        };
        this.latestRateLimit = info;
        return info;
      }
      return res.rateLimit ?? this.latestRateLimit;
    } catch {
      return this.latestRateLimit;
    }
  }
}
