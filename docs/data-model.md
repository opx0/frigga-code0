# ShipTrace data model

ShipTrace stores everything in one MongoDB database. Eight Mongoose models live in `server/src/models/` and are re-exported from `server/src/models/index.ts`. Schema definitions are the source of truth; this document explains the relationships, indexes, and write paths.

## Collections and relationships

```mermaid
erDiagram
    REPOSITORIES ||--o{ PULL_REQUESTS : owns
    REPOSITORIES ||--o{ PR_ENRICHMENTS : enriches
    REPOSITORIES ||--o{ RELEASES : ships
    REPOSITORIES ||--o| REPO_INTELS : caches
    REPOSITORIES ||--o{ SYNC_SNAPSHOTS : snapshots
    REPOSITORIES ||--o{ DELIVERY_OBJECTIVES : targets
    RELEASES ||--o| RELEASE_ANNOTATIONS : annotated_by
    PULL_REQUESTS ||--o| PR_ENRICHMENTS : enriched_by
```

All child documents reference `repositories._id` through `repositoryId` (`ObjectId`). `release_annotations` also keys on `githubReleaseId`, matching the GitHub release record without merging the team note into the synced release body.

## Index inventory

Unique indexes enforce idempotent writes. Sort indexes match the query paths used by analytics loading and lists.

| Collection | Index | Type | Purpose |
|---|---|---|---|
| `repositories` | `{ fullName: 1 }` | unique | Normalised `owner/repo` identity; prevents duplicate registration |
| `pull_requests` | `{ repositoryId: 1, number: 1 }` | unique compound | Natural key for `bulkWrite` upserts |
| `pull_requests` | `{ repositoryId: 1, mergedAtGh: -1 }` | non-unique compound | Latest merged PR enrichment selection and sorted evidence |
| `releases` | `{ repositoryId: 1, githubReleaseId: 1 }` | unique compound | Natural key for release upserts |
| `releases` | `{ repositoryId: 1, publishedAtGh: -1 }` | non-unique compound | Release ordering and timelines |
| `pr_enrichments` | `{ repositoryId: 1, prNumber: 1 }` | unique compound | One enrichment document per PR per repository |
| `release_annotations` | `{ repositoryId: 1, githubReleaseId: 1 }` | unique compound | One team annotation per release per repository |
| `delivery_objectives` | `{ repositoryId: 1, metricKey: 1 }` | unique compound | One objective per supported metric per repository |
| `repo_intels` | `{ repositoryId: 1 }` | unique single field | One cached intel document per repository |
| `sync_snapshots` | `{ repositoryId: 1, capturedAt: -1 }` | non-unique compound | Latest snapshot reads and drift history |

In addition, `repositoryId` on child schemas has a single-field index where declared in the schema (`index: true`), which supports cascade deletes and per-repository loads.

## Collection details

### `repositories`

Tracks GitHub metadata, profile context, sync state, ETags, and quota.

Key fields:

- Identity: `fullName` (lowercase, unique), `owner`, `name`, `htmlUrl`, `defaultBranch`, `description`, `homepage`, `licenseName`, `topics`.
- Footprint: `language`, `languages` (`{ name, bytes, pct }[]`), `starsCount`, `forksCount`, `openIssuesCount`, `sizeKb`, `isArchived`, `isFork`, `createdAtGh`, `pushedAtGh`.
- Profile: `profileType` (`ecosystem`, `ai-assisted`, `hardware-sensitive`, `custom`), `profileLabel`, `profileContext`, `coreQuestion`.
- Sync state: `syncStatus` (`never`, `synced`, `partial`, `rate_limited`, `error`), `enrichmentStatus` (`none`, `complete`, `partial`, `skipped`, `rate_limited`), `enrichmentNote`, `lastSyncedAt`, `snapshotCapturedAt`, `lastSyncError`, `isPreseeded`.
- Conditional requests: `repoEtag`, `prEtag`, `releasesEtag`.
- Quota: `rateLimit` (`limit`, `remaining`, `used`, `resetAt`, `resource`, `lastCheckedAt`).

### `pull_requests`

Base records populated from the closed PR list endpoint.

Key fields: `number`, `title`, `state` (`open` or `closed`), `authorLogin`, `authorType`, `isBot`, `htmlUrl`, `createdAtGh`, `updatedAtGh`, `closedAtGh`, `mergedAtGh`, `headSha`, `baseRef`, `headRef`, `labels`, `cycleTimeHours`, `isRevertHeuristic`, `linkedPrNumbers`.

`mergedAtGh` is `null` for closed-unmerged PRs. Cycle time is calculated only when `merged_at` exists. Revert detection uses title, head branch, and labels at parse time.

### `pr_enrichments`

Detail from at most the latest 15 merged PRs per repository. The cap is `MAX_ENRICHED_PRS` in `server/src/domain/provenance.ts`.

Key fields:

- Identity and diff: `prNumber`, `headSha`, `additions`, `deletions`, `changedFiles`, `commitsCount`.
- Review rigor: `mergedByLogin`, `isSelfMerged`, `commentsCount`, `reviewCommentsCount`.
- CI: `ciStatus` (`pass`, `fail`, `pending`, `neutral`, `none`, `unknown`), counts (`ciTotalCount`, `ciPassedCount`, `ciFailedCount`, `ciPendingCount`), `checkRuns` summaries (`name`, `status`, `conclusion`, `htmlUrl`).
- Fetch status: `fetchStatus` (`complete`, `partial`, `failed`), `errorNote`, `enrichedAt`.

### `releases`

Release records from GitHub's releases endpoint.

Key fields: `githubReleaseId`, `tagName`, `tagStream` (parsed from tag prefix), `name`, `body`, `htmlUrl`, `authorLogin`, `draft`, `prerelease`, `createdAtGh`, `publishedAtGh`.

### `release_annotations`

Team classifications stored separately from GitHub release records so syncs cannot overwrite notes.

Key fields: `githubReleaseId`, `tagName`, `classification` (`Normal`, `Hotfix`, `Rollback`, `Investigation`), `note` (max 1000 chars), `updatedBy` (max 80 chars), timestamps. Upsert verifies the release exists for the repository before writing.

### `delivery_objectives`

User-defined thresholds evaluated live by the analytics calculator.

Key fields: `metricKey` (one of five keys), `label` (max 120 chars), `targetValue` (positive), `comparator` (`lte` or `gte`), `notes` (max 500 chars).

Seed writes default objectives with `$setOnInsert`, so rerunning the seed does not overwrite user edits. Creating a duplicate metric objective for a repository hits the compound unique index.

### `repo_intels`

Cached lazy intelligence for tab scopes. Each field is nullable until refreshed.

- `openPrs`: sampled open PR queue summary.
- `verification`: workflows, workflow runs, sampled check runs, review rigor, community profile, CODEOWNERS, branch protection.
- `contributorsAndIssues`: contributor commit shares, 52-week participation, open and recent closed issue responsiveness.

Each section stores its own `fetchedAt` and `status` (`ok`, `partial`, `rate_limited`, `unavailable`). Freshness is 15 minutes in `WorkspaceCrudService`, overridden by `force: true`. Section updates replace only the requested scope, and previous cached sections are preserved when a refresh is rate-limited.

### `sync_snapshots`

Append-only baseline captured after each sync and once during seeding. Each snapshot stores the 90-day default metrics at `capturedAt`, plus `syncStatus`, `enrichmentStatus`, `note`, merged PR count, median and p90 cycle time, median PR size, CI pass rate, release interval, and top contributor share. Analytics returns the latest 25 snapshots to drive the drift table.

## Write paths

### Live sync

`WorkspaceCrudService.syncRepository()` orchestrates writes:

1. Fetch repository metadata with `If-None-Match` from `repoEtag`. Update metadata and `repoEtag` only on a changed response.
2. Fetch languages when metadata changed or `languages` is empty.
3. Fetch closed PRs with `prEtag`, max two pages. Upsert collected rows with `bulkUpsertPullRequests()`. Advance `prEtag` only when pagination is complete. If truncated, keep the previous ETag and record a partial sync note.
4. Fetch releases with `releasesEtag`, max one page. Same ETag and completeness rule via `bulkUpsertReleases()`.
5. Enrich the latest 15 merged PRs with per-PR detail and check runs, then upsert with `bulkUpsertEnrichments()`. Failures stay isolated as `complete`, `partial`, or `rate_limited`.
6. Save repository status fields and rate limit, then append a `sync_snapshots` row on a best-effort basis.

All three bulk upserts use `updateOne` operations with `upsert: true`, `$set` updates, `ordered: false`, and filters on the unique natural keys. The returned count is `upsertedCount + modifiedCount`.

### Conditional ETag and pagination

- Repository metadata, closed PRs, and releases each have their own ETag column.
- `304 Not Modified` skips base writes for that resource and leaves stored data untouched.
- `fetchPaginatedList()` marks responses complete only when there is no next page or the loop finishes normally. Quota stop (`remaining < 5` on PR lists) and page-cap stops with a next link both set `complete: false` and return `etag: null`.
- Partial pages may still upsert rows already fetched, but the ETag is not replaced, so the next sync sends the older ETag and gets a fresh full scan to backfill missing rows.

### Seed writes

`seedPreseededRepositories()` in `server/src/scripts/seed.ts`:

- Upserts the three profile repositories by lowercase `fullName`.
- Upserts PRs, enrichments, and releases using the same helpers as live sync.
- Inserts default objectives with `$setOnInsert`.
- Upserts cached extended intel when present.
- Creates one baseline snapshot only if the repository has no snapshots.

The seeder is idempotent across repeated runs.

### Cascade delete

`DELETE /api/v1/repositories/:id` removes documents from all seven child collections in parallel with the repository document. There are no MongoDB foreign keys; cascade behavior is explicit in `WorkspaceCrudService.deleteRepository()`. A repository delete does not affect documents belonging to other repositories.

## Data integrity rules

- Repository identifiers are parsed and normalised before persistence. Non-GitHub URLs and invalid path segments are rejected.
- GitHub payloads are parsed with Zod before model writes. Missing optional fields become `null` or defaults rather than `undefined`.
- PR and release timestamps are converted to `Date` on upsert; invalid dates fail Mongoose validation.
- Unique compound indexes are the final guard against duplicate writes under concurrent sync or registration.
- Release annotations and objectives are user-owned data. GitHub sync never deletes them; only an explicit delete request removes them.
- Sync snapshots use independent copies of calculated values, so later edits to objectives or annotations do not rewrite history.
