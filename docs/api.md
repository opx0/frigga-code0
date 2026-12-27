# ShipTrace API reference

The backend exposes a JSON API under `/api/v1`, implemented in `server/src/routes/api.ts`. There are 16 route handlers. Request bodies, query parameters, path IDs, and GitHub responses are validated with Zod; errors use one envelope shape.

## Base URL and envelopes

- Local development: `http://localhost:5000/api/v1`
- Vite dev proxy target for `/api`: `http://localhost:5000`
- Production single-process mode: same origin as the built React app

Success:

```json
{
  "ok": true,
  "data": {}
}
```

Error:

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "path": "repository", "message": "Provide a GitHub owner/repo slug or repository URL" }
    ]
  }
}
```

`details` is present only for errors that carry structured context, such as Zod issues or rate-limit metadata. A request that matches no route returns HTTP `404` with `error.code = "ROUTE_NOT_FOUND"`; unknown `/api/*` paths always return JSON, even when the SPA fallback is enabled.

## Shared filters

`GET /repositories` and `GET /repositories/:id/analytics` accept the same query parameters:

| Query | Allowed values | Default | Meaning |
|---|---|---|---|
| `windowDays` | `30`, `90`, `180`, `365`, `all` | `90` | Analysis window anchored to the repository's snapshot timestamp or server time |
| `excludeBots` | `true`, `false` | `true` | Exclude PR authors detected as bots while still reporting the excluded count |
| `tagStream` | any trimmed string up to 120 chars | `all` | Restrict release metrics to one monorepo tag stream |
| `includePrereleases` | `true`, `false` | `false` | Include prerelease entries in release calculations |

Invalid enum values, malformed repository IDs, and invalid bodies return `400 VALIDATION_ERROR`.

## Route index

| # | Method | Path | Purpose | Success |
|---:|---|---|---|---|
| 1 | `GET` | `/health` | Service and database status | `200` |
| 2 | `GET` | `/rate-limit` | Current GitHub core rate-limit snapshot | `200` |
| 3 | `GET` | `/repositories` | List stored repositories with summary metrics and objectives | `200` |
| 4 | `POST` | `/repositories` | Register a public GitHub repository and optionally sync immediately | `201` |
| 5 | `GET` | `/repositories/:id` | Fetch one repository record | `200` |
| 6 | `POST` | `/repositories/:id/sync` | Refresh metadata, PRs, releases, enrichment, and snapshot | `200` |
| 7 | `POST` | `/repositories/:id/intel` | Refresh cached lazy GitHub intel by scope | `200` |
| 8 | `DELETE` | `/repositories/:id` | Delete repository and all dependent collections | `200` |
| 9 | `GET` | `/repositories/:id/analytics` | Compute full analytics payload for active filters | `200` |
| 10 | `GET` | `/repositories/:id/objectives` | List delivery objectives for a repository | `200` |
| 11 | `POST` | `/repositories/:id/objectives` | Create one objective | `201` |
| 12 | `PATCH` | `/repositories/:id/objectives/:objectiveId` | Update objective fields | `200` |
| 13 | `DELETE` | `/repositories/:id/objectives/:objectiveId` | Delete one objective | `200` |
| 14 | `GET` | `/repositories/:id/annotations` | List release annotations | `200` |
| 15 | `PUT` | `/repositories/:id/releases/:releaseId/annotation` | Create or replace a release annotation | `200` |
| 16 | `DELETE` | `/repositories/:id/releases/:releaseId/annotation` | Delete a release annotation | `200` |

`:id` and `:objectiveId` must be 24-character hexadecimal MongoDB ObjectIds. `:releaseId` is a positive integer GitHub release ID.

## Health and quota

### `GET /health`

Returns service readiness based on `mongoose.connection.readyState`. HTTP status stays `200`; `status` becomes `degraded` and `database` becomes `disconnected` if MongoDB is not connected.

```json
{
  "ok": true,
  "service": "shiptrace-api",
  "status": "healthy",
  "database": "connected",
  "timestamp": "2026-12-27T09:12:00.000Z"
}
```

### `GET /rate-limit`

Calls GitHub's `/rate_limit` endpoint and returns the observed core quota.

```json
{
  "ok": true,
  "data": {
    "rateLimit": {
      "limit": 60,
      "remaining": 59,
      "used": 1,
      "resetAt": "2026-12-27T10:12:00.000Z",
      "resource": "core",
      "lastCheckedAt": "2026-12-27T09:12:00.000Z"
    }
  }
}
```

If GitHub cannot be reached or returns an invalid payload, the global error handler returns `502 UPSTREAM_ERROR`.

## Repositories and sync

### `GET /repositories`

Returns an array of `{ repository, summary }` items ordered with preseeded profiles first, then registration order. `summary` contains `counts`, `metrics`, `objectives`, `availableTagStreams`, `windowAnchoredAt`, and `distributions` for the supplied filters.

```json
{
  "ok": true,
  "data": {
    "repositories": [
      {
        "repository": {
          "id": "674f...",
          "fullName": "vitejs/vite",
          "profileType": "ecosystem",
          "profileLabel": "Established Ecosystem",
          "syncStatus": "synced",
          "enrichmentStatus": "complete"
        },
        "summary": {
          "counts": { "mergedPullRequestsInWindow": 180 },
          "metrics": { "medianPrCycleTimeHours": { "value": 4.2, "status": "ok" } },
          "objectives": [],
          "availableTagStreams": ["all", "core", "plugin-legacy"],
          "windowAnchoredAt": "2026-12-26T12:00:00.000Z",
          "distributions": {}
        }
      }
    ]
  }
}
```

The example abbreviates fields. Full shapes are defined in `server/src/domain/types.ts` and mirrored in `client/src/types/api.ts`.

### `POST /repositories`

Registers a public GitHub repository. Accepts `owner/repo`, `github.com/owner/repo`, or `https://github.com/owner/repo` URLs. `syncOnCreate` defaults to `true`.

```json
{
  "repository": "https://github.com/acme/widgets",
  "syncOnCreate": true
}
```

Returns `201` with:

```json
{
  "ok": true,
  "data": {
    "repository": { "id": "674f...", "fullName": "acme/widgets", "syncStatus": "synced" },
    "syncSummary": {
      "repositoryId": "674f...",
      "fullName": "acme/widgets",
      "syncStatus": "synced",
      "enrichmentStatus": "complete",
      "enrichmentNote": null,
      "prsNotModified": false,
      "releasesNotModified": false,
      "pullRequestsUpserted": 18,
      "releasesUpserted": 2,
      "pullRequestsEnriched": 15,
      "pullRequestsPaginationComplete": true,
      "releasesPaginationComplete": true,
      "rateLimit": { "remaining": 45 }
    }
  }
}
```

Behavior and errors:

- Missing metadata, a private/non-existent repository, or a GitHub `404` returns `404 NOT_FOUND`.
- Duplicate normalised `fullName` returns `409 CONFLICT` (a race at the unique index maps to `409 DUPLICATE_RESOURCE`).
- If `syncOnCreate` is `false`, `syncSummary` is `null` and only metadata is fetched.
- If base PR or release pagination is truncated by quota or page limits, the repository still saves collected rows but reports `syncStatus: "partial"`, sets `pullRequestsPaginationComplete` or `releasesPaginationComplete` to `false`, keeps the previous ETag, and includes an explanatory note in `enrichmentNote`.

### `GET /repositories/:id`

Returns `{ repository }` or `404 NOT_FOUND`.

### `POST /repositories/:id/sync`

Runs the full sync pipeline for a stored repository. Body may be empty.

Returns `{ syncSummary }`. `syncStatus` values are `synced`, `partial`, `rate_limited`, `error`, or `never`. `enrichmentStatus` values are `none`, `complete`, `partial`, `skipped`, or `rate_limited`.

- `304 Not Modified` on metadata, PRs, and releases skips base upserts while still checking enrichment.
- Enrichment is capped at the latest 15 merged PRs.
- A rate limit during base fetches returns `429 GITHUB_RATE_LIMITED` and stores `syncStatus: "rate_limited"` with the error message.
- A rate limit during enrichment returns `200` with `syncStatus: "partial"` and `enrichmentStatus: "rate_limited"`; base PR and release data stay committed.
- Truncated pagination returns `200` with `syncStatus: "partial"` and keeps the previous ETag for the incomplete collection so a later sync can backfill.

### `POST /repositories/:id/intel`

Refreshes lazy GitHub intelligence cached in `repo_intels`. Requests use a scope and optional force flag.

```json
{
  "scope": "all",
  "force": false
}
```

| Scope | Refreshes | Default freshness |
|---|---|---|
| `header` | Repository footprint metadata and languages | Refetch when missing or `force: true` |
| `flow` | Open PR queue sample | 15 minutes unless `force: true` |
| `verification` | Workflows, workflow runs, check-run sample, review rigor, community profile, CODEOWNERS, branch protection | 15 minutes unless `force: true` |
| `contributors` | Contributors, 52-week participation, issue responsiveness | 15 minutes unless `force: true` |
| `all` | All of the above | 15 minutes per section unless `force: true` |

Returns `{ repository, extendedIntel, rateLimit }`. A fork's community profile reports `status: "fork_na"` rather than an error. Sections that hit GitHub rate limits keep their previous cached value where available.

### `DELETE /repositories/:id`

Deletes the repository document and dependent documents in `pull_requests`, `pr_enrichments`, `releases`, `release_annotations`, `delivery_objectives`, `repo_intels`, and `sync_snapshots`.

```json
{ "ok": true, "data": { "deleted": true, "id": "674f..." } }
```

### `GET /repositories/:id/analytics`

Computes the complete analytics response for the shared filter query params. The response contains:

- `repository` and normalized `filters`
- `windowAnchoredAt` and `availableTagStreams`
- `counts` for stored PRs, merged PRs in window, closed-unmerged PRs, excluded bots, enriched PRs, and releases
- 19 `metrics`, each with value, displayValue, unit, sampleSize, status, provenance, dataSource, boundaryDefinition, evidenceType, and evidenceIds
- `distributions` for PR size buckets, weekly velocity timeline, tag streams, CI status counts, PR size and cycle-time scatter, review rigor, contributor shares, bus factor, momentum deltas, and release evidence
- `objectives` evaluated as `pass`, `breach`, or `insufficient_data`
- `syncSnapshots` (latest 25)

Unknown repository returns `404 NOT_FOUND`.

## Delivery objectives

Objective metric keys:

| Key | Default comparator | Unit |
|---|---|---|
| `median_pr_cycle_time_hours` | `lte` | hours |
| `release_interval_days` | `lte` | days |
| `median_pr_size_lines` | `lte` | lines |
| `ci_pass_rate_pct` | `gte` | % |
| `top_contributor_share_pct` | `lte` | % |

### `GET /repositories/:id/objectives`

Returns `{ objectives: DeliveryObjectiveInput[] }`, sorted by creation time.

### `POST /repositories/:id/objectives`

```json
{
  "metricKey": "median_pr_cycle_time_hours",
  "label": "Review turnaround",
  "targetValue": 24,
  "comparator": "lte",
  "notes": "Keep median PR cycle time under one day."
}
```

`label` defaults from `OBJECTIVE_METRIC_META`; `comparator` defaults from the metric key; `notes` defaults to `""`. Target value must be positive. One objective per `(repositoryId, metricKey)` is enforced by a unique index, so duplicates return `409 DUPLICATE_RESOURCE`. Returns `201` with `{ objective }`.

### `PATCH /repositories/:id/objectives/:objectiveId`

Accepts any subset of `label`, `targetValue`, `comparator`, and `notes`. An empty body fails validation. Returns `{ objective }` or `404 NOT_FOUND`.

### `DELETE /repositories/:id/objectives/:objectiveId`

Returns `200` with `{ deleted: true, id }` or `404 NOT_FOUND`.

## Release annotations

Classification must be one of `Normal`, `Hotfix`, `Rollback`, or `Investigation`. Annotations are stored separately from GitHub release records so re-syncs never overwrite team notes.

### `GET /repositories/:id/annotations`

Returns `{ annotations }` sorted by most recently updated.

### `PUT /repositories/:id/releases/:releaseId/annotation`

Upserts an annotation for an existing release ID on this repository.

```json
{
  "classification": "Hotfix",
  "note": "Patched edge client route after rollback alert.",
  "updatedBy": "Release Lead"
}
```

`note` defaults to `""`; `updatedBy` defaults to `"Team"`. Returns `200` with `{ annotation }`. If the release ID does not exist for the repository, returns `404 NOT_FOUND`.

### `DELETE /repositories/:id/releases/:releaseId/annotation`

Deletes the annotation matching the repository and release ID. Returns `200` with `{ deleted: true, githubReleaseId }` or `404 NOT_FOUND`.

## Error status summary

| Status | Code | Typical cause |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | Zod validation failed on body, query, or path param |
| 400 | `INVALID_ID` | Mongoose cast failure |
| 400 | `MONGOOSE_VALIDATION_ERROR` | Schema validator rejected a value |
| 400 | `BAD_REQUEST` | Domain-level bad request, such as invalid repository slug |
| 404 | `NOT_FOUND` | Repository, objective, release, annotation, or GitHub resource missing |
| 404 | `ROUTE_NOT_FOUND` | No matching route |
| 409 | `DUPLICATE_RESOURCE` | Unique index conflict, such as duplicate repository or objective |
| 409 | `CONFLICT` | Explicit conflict from service logic |
| 429 | `GITHUB_RATE_LIMITED` | GitHub core quota exhausted during request |
| 502 | `UPSTREAM_ERROR` | GitHub network failure, invalid payload, or denied request |
| 500 | `INTERNAL_ERROR` | Unhandled server error |

## Client usage

`client/src/api/client.ts` wraps every endpoint. `apiRequest()` adds `Content-Type: application/json`, parses the envelope, throws `ApiClientError` when `ok` is false or non-2xx, and returns `data`. Filter serialization maps `windowDays`, `excludeBots`, `tagStream`, and `includePrereleases` to query names. Error messages and codes are displayed directly in UI error states and sync notices.
