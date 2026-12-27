# ShipTrace codebase guide

This is the developer map for the ShipTrace repository. It explains how the server and client are put together, where each responsibility lives, and how a request moves through the system. Setup and run commands live in the [README](../README.md); endpoint contracts are in [api.md](api.md), collections and indexes in [data-model.md](data-model.md), and test coverage in [testing.md](testing.md).

## Repository layout

```text
frigga-code0/
├── server/
│   ├── src/
│   │   ├── index.ts                 # process entry: env, Mongo connection, HTTP server
│   │   ├── app.ts                   # Express app factory, middleware order, SPA fallback
│   │   ├── config/env.ts            # dotenv loading and Zod env validation
│   │   ├── routes/api.ts            # 16 /api/v1 route handlers
│   │   ├── validation/schemas.ts    # Zod schemas for params, bodies, and filters
│   │   ├── middleware/errorHandler.ts
│   │   ├── errors/AppError.ts
│   │   ├── domain/
│   │   │   ├── types.ts             # shared domain contracts
│   │   │   ├── provenance.ts        # 19 metric definitions, boundaries, sample limits
│   │   │   ├── stats.ts             # median, percentile, rounding helpers
│   │   │   └── tagStream.ts         # cycle time, bot/revert/tag parsing
│   │   ├── models/                  # 8 Mongoose schemas and compound indexes
│   │   ├── services/
│   │   │   ├── AnalyticsCalculatorService.ts
│   │   │   ├── GitHubAdapterService.ts
│   │   │   ├── WorkspaceCrudService.ts
│   │   │   └── repositoryPersistence.ts
│   │   ├── scripts/
│   │   │   ├── seed.ts
│   │   │   └── capturePreseededSnapshots.ts
│   │   ├── seeds/preseededSnapshots.json
│   │   └── __tests__/
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── client/
│   ├── src/
│   │   ├── main.tsx                 # React root, fonts, web platform polyfills
│   │   ├── App.tsx                  # shell state, URL sync, comparison/workspace switch
│   │   ├── api/client.ts            # typed fetch wrapper and endpoint methods
│   │   ├── components/              # views, charts, dialogs, six workspace tabs
│   │   ├── lib/                     # formatting, dossier export, dialog/popover helpers
│   │   ├── types/api.ts             # client-side API contracts
│   │   ├── index.css                # Tailwind v4 theme and design tokens
│   │   └── __tests__/
│   ├── .env.example
│   ├── package.json
│   └── vite.config.ts
├── docs/                            # architecture diagrams, screenshots, codebase notes
├── .github/workflows/ci.yml         # server + client CI jobs
├── docker-compose.yml               # MongoDB 7 with healthcheck
├── Procfile                         # single web process for Heroku-style deploy
└── package.json                     # root build, start, seed, and test scripts
```

The project uses two independent TypeScript packages rather than a workspace monorepo. The root `package.json` only coordinates scripts with `npm --prefix`. The server compiles to `server/dist`; the client compiles to `client/dist`.

## Request lifecycle

```mermaid
flowchart LR
    Browser["React client<br/>client/src"] -->|"fetch /api/v1"| Middleware["Express middleware<br/>Helmet, CORS, JSON"]
    Middleware --> Router["routes/api.ts"]
    Router --> Validate["Zod validation<br/>params, query, body"]
    Validate --> Service["WorkspaceCrudService"]
    Service --> Analytics["AnalyticsCalculatorService<br/>pure calculation"]
    Service --> Mongo[("MongoDB<br/>8 collections")]
    Service --> Adapter["GitHubAdapterService"]
    Adapter -->|"REST + ETag"| GitHub["GitHub REST API"]
    Analytics --> Service
    Mongo --> Service
    GitHub --> Adapter
    Service --> Envelope["JSON envelope<br/>ok: true, data"]
    Envelope --> Browser
    Validate -.->|"invalid input"| Errors["errorHandler"]
    Service -.->|"AppError"| Errors
    Adapter -.->|"AppError"| Errors
    Errors -->|"ok: false, error"| Browser
```

### Server bootstrap

`server/src/index.ts` calls `loadEnv()`, resolves `client/dist` as the static directory when `NODE_ENV=production` or `SERVE_STATIC=true`, builds the services, and calls `createApp()`. In the normal process it connects Mongoose before listening. When `AWS_LAMBDA_HTTP_ENDPOINT` is set, it parses host/port with `parseHttpListenTarget()` and binds HTTP first to meet Lambda Web Adapter init limits, while connecting lazily in the background and awaiting readiness on API requests through `ensureDatabaseConnection`. `SIGINT` and `SIGTERM` close the HTTP server and disconnect Mongoose.

`createApp()` in `server/src/app.ts` accepts optional `clientOrigin`, `staticDir`, service overrides, and `ensureDatabaseConnection`. The service overrides are how tests inject a mock GitHub adapter without touching real network calls. Middleware order matters:

1. `trust proxy` and Helmet CSP. `connect-src` is limited to configured client origins.
2. CORS callback. Requests with no `Origin`, same-host origins, `*`, or an allowlisted origin pass. Others fail through the error handler.
3. `express.json({ limit: '1mb' })`.
4. Optional database-readiness middleware when `ensureDatabaseConnection` is supplied: `/rate-limit` skips it, `/health` races it against a 2.5-second timeout so readiness can report a disconnected database, and other `/api/v1` routes await it and pass failures to the error handler.
5. `/api/v1` router, then `/api` JSON `404` handler so unknown API paths never fall through to the SPA.
6. Static files and `index.html` SPA fallback when `staticDir` contains `index.html`.
7. General `404` and centralized error handler.

Environment loading in `server/src/config/env.ts` reads `server/.env`, then the root `.env` if present, then `process.env`, and validates with Zod. Defaults are port `5000`, `mongodb://127.0.0.1:27017/shiptrace`, `http://localhost:5173`, empty `GITHUB_TOKEN`, `development`, and `SERVE_STATIC=false`.

### Validation and error contracts

Every request body, query string, route parameter, GitHub response, and env value is validated at its boundary. Route handlers parse input with schemas from `server/src/validation/schemas.ts` and pass typed values to services. Errors are normalised by `server/src/middleware/errorHandler.ts`:

| Error source | HTTP status | `error.code` |
|---|---|---|
| Zod request validation | 400 | `VALIDATION_ERROR` |
| Mongoose `CastError` | 400 | `INVALID_ID` |
| Mongoose validation | 400 | `MONGOOSE_VALIDATION_ERROR` |
| `AppError.badRequest` | 400 | `BAD_REQUEST` |
| `AppError.notFound` or missing record | 404 | `NOT_FOUND` |
| Unknown API path | 404 | `ROUTE_NOT_FOUND` |
| Duplicate unique key (`E11000`) | 409 | `DUPLICATE_RESOURCE` |
| `AppError.conflict` | 409 | `CONFLICT` |
| GitHub rate limit | 429 | `GITHUB_RATE_LIMITED` |
| GitHub network or payload failure | 502 | `UPSTREAM_ERROR` |
| Unhandled error | 500 | `INTERNAL_ERROR` |

## Backend modules

| Module | Responsibility |
|---|---|
| `server/src/services/WorkspaceCrudService.ts` | Repository registration, sync orchestration, lazy intel refresh, analytics reads, objective and annotation CRUD, cascade deletion. It owns the repository-level failure policy: partial enrichment or partial pagination produces a `partial` sync instead of corrupting base data. |
| `server/src/services/GitHubAdapterService.ts` | All GitHub REST access. Builds headers, sends `If-None-Match`, parses responses with Zod, tracks core rate limits, paginates PRs and releases, fetches merged PR detail and check runs, and loads collapsed open-PR, verification, and contributor/issue intel sections. |
| `server/src/services/AnalyticsCalculatorService.ts` | Pure calculation over supplied repository, PR, enrichment, release, annotation, objective, intel, and snapshot inputs. No Mongo, HTTP, or Express imports. Returns metrics, distributions, evidence payloads, objective evaluations, and boundary metadata. |
| `server/src/services/repositoryPersistence.ts` | Shared conversion and persistence helpers used by live sync and seeding. Converts repository documents to records, performs ordered-false `bulkWrite` upserts keyed by natural identifiers, and builds the 90-day baseline snapshot payload. |
| `server/src/domain/provenance.ts` | Single source of truth for the 19 metric definitions, the five measurement boundary statements, `MIN_PR_SAMPLE_SIZE = 5`, `MAX_ENRICHED_PRS = 15`, and default objective labels/comparators. |
| `server/src/domain/stats.ts` | `roundTo`, `computeMedian`, and linear-interpolated `computePercentile`. |
| `server/src/domain/tagStream.ts` | PR cycle time, bot detection, monorepo tag stream parsing, linked PR extraction, and revert heuristics. |
| `server/src/models/` | Eight Mongoose schemas. See [data-model.md](data-model.md). |

### Sync orchestration

`WorkspaceCrudService.syncRepository()` runs the same pipeline for registration and manual re-sync:

```mermaid
sequenceDiagram
    autonumber
    participant W as WorkspaceCrudService
    participant G as GitHubAdapterService
    participant M as MongoDB
    participant A as AnalyticsCalculatorService

    W->>G: fetchRepositoryMetadata(etag)
    alt 304 Not Modified
        G-->>W: notModified, no metadata body
    else 200
        G-->>W: metadata, new ETag
        W->>M: update repository metadata
    end
    W->>G: fetchLanguages() when metadata changed or languages empty
    W->>G: fetchClosedPullRequests(prEtag, max 2 pages)
    alt complete response
        G-->>W: rows, first-page ETag, complete=true
        W->>M: upsert rows by repositoryId + number
        W->>M: save prEtag
    else truncated by quota or page limit
        G-->>W: partial rows, etag=null, complete=false
        W->>M: upsert collected rows, keep previous prEtag
    end
    W->>G: fetchReleases(releasesEtag, max 1 page)
    W->>M: upsert releases, save ETag only when complete
    W->>G: enrich latest 15 merged PRs (detail + check runs)
    W->>M: upsert pr_enrichments by repositoryId + prNumber
    W->>M: save repository sync/enrichment status and rate limit
    W->>A: calculate 90-day baseline snapshot
    W->>M: append sync_snapshots document
```

Pagination behavior is deliberate. `fetchPaginatedList()` marks a result `complete: false` when quota drops below the continuation threshold or the page cap is reached while GitHub still advertises a next page. Truncated responses return `etag: null` and preserve the previous stored ETag so a later sync refetches and backfills missing pages instead of treating a partial list as final. See the pagination recovery case in [testing.md](testing.md).

Enrichment covers at most the 15 most recently merged PRs in the repository. `enrichMergedPullRequests()` isolates per-PR failures, keeps successful rows, and reports `complete`, `partial`, or `rate_limited`. A rate limit during enrichment does not roll back base PRs or releases.

### Analytics engine

`AnalyticsCalculatorService.calculate()` receives a full input snapshot plus filters and a reference date, then computes everything in memory. The analysis window anchors to `referenceDate ?? snapshotCapturedAt ?? lastSyncedAt ?? now`, so tests and snapshots do not silently depend on the wall clock. The calculation:

1. Filters PRs and releases by window, bot toggle, tag stream, and prerelease toggle. Merged-only metrics ignore closed-unmerged PRs.
2. Applies the 5-PR minimum sample guard. Insufficient windows return `status: 'insufficient_sample'` rather than fabricated medians.
3. Builds each metric as a `ProvenancedMetric` with value, display value, unit, sample size, status, provenance label, data source, boundary definition, evidence type, and evidence IDs.
4. Builds distributions: weekly velocity timeline, PR size buckets, tag streams, CI status counts, review rigor, momentum deltas against the prior equal-length window, and strict `>50%` integer bus factor.
5. Evaluates delivery objectives using each metric's `lte`/`gte` comparator and marks `pass`, `breach`, or `insufficient_data`.
6. Leaves `deploymentReworkRate` and `failedDeploymentRecoveryTime` explicitly `unavailable` with `Requires Deployment Telemetry` provenance.

The frontend never computes authoritative numbers. It renders server values, labels, evidence IDs, and boundary text.

### GitHub adapter behavior

- **Identifier parsing.** `parseGitHubRepoIdentifier()` accepts `owner/repo`, `github.com/owner/repo`, and `https://github.com/owner/repo` URLs, normalises full names to lowercase, and rejects non-GitHub hosts or invalid path segments.
- **Conditional requests.** Repository metadata, PR lists, and release lists accept previous ETags and send `If-None-Match`. `304` responses return `notModified: true` and skip base upserts.
- **Pagination.** PR list requests use `state=closed&sort=updated&direction=desc&per_page=100`, default max two pages, and stop before continuing when remaining quota falls below 5. Releases default to one page of 100.
- **Response parsing.** GitHub JSON is parsed with Zod schemas before it becomes domain input. Unexpected payloads become `502 UPSTREAM_ERROR`.
- **Rate limits.** Response headers feed `RateLimitInfo` and `GET /api/v1/rate-limit`. HTTP `403` with exhausted quota or rate-limit text and HTTP `429` become `429 GITHUB_RATE_LIMITED` with reset metadata.
- **Lazy intel.** `fetchOpenPullRequestsIntel()`, `fetchVerificationIntel()`, and `fetchContributorsAndIssuesIntel()` map to `flow`, `verification`, and `contributors` scopes. Fork repositories get `fork_na` community profile status. Verification uses `/stats/participation` instead of `/stats/code_frequency` to avoid HTTP 422 on very large repositories.
- **Failure isolation.** Language, workflow, workflow-run, CODEOWNERS, and branch-protection calls handle expected unavailable responses without failing the whole sync. Enrichment catches rate-limit and per-PR errors per target.

## Frontend architecture

`client/src/main.tsx` loads Manrope and JetBrains Mono variable fonts, applies the local web platform initialisation, and mounts `<App />` under `StrictMode`. `client/src/App.tsx` owns:

- `selectedRepoId`, `workspaceTab`, `sharedWindowDays`, and `sharedExcludeBots`.
- URL persistence via `?repo=<id>&tab=<id>&window=<days>&bots=0` with `history.pushState` / `replaceState` and `popstate` handling.
- React Query hooks for repository list and GitHub rate limit, plus lazy loading of `WorkspaceView` in its own bundle.

No global state library is used. Server state is cached with TanStack Query; local UI state stays in components.

### Key client modules

| Path | Role |
|---|---|
| `client/src/api/client.ts` | Fetch wrapper. Adds JSON headers, parses `{ok,data,error}` envelopes, throws `ApiClientError(status, code, message, details)`, exposes `shipTraceApi` methods and `WINDOW_OPTIONS`. |
| `client/src/components/ComparisonView.tsx` | Landing view with profile cards, filter controls, sortable comparison matrix, add-repository form, rate-limit display, and sync feedback. |
| `client/src/components/WorkspaceTickerHeader.tsx` | Repository header: footprint stats, language bar, sync and export controls, global filter bar, status banners, and six accessible tab buttons. Exports `WORKSPACE_TABS`. |
| `client/src/components/WorkspaceView.tsx` | Loads `/repositories/:id/analytics` for the current filter set, runs sync and lazy intel mutations, invalidates React Query caches, and renders the active tab and evidence drawer. |
| `client/src/components/tabs/` | `OverviewTab`, `CodeFlowTab`, `ReleasesTab`, `VerificationTab`, `ContributorsTab`, `GovernanceTab`. Each tab is a pure presentation over analytics/intel data plus callbacks. |
| `client/src/components/EvidenceDrawer.tsx` | Native dialog slide-over listing backing PRs or releases with search, filters, CI chips, self-merge indicators, and GitHub links. |
| `client/src/components/ChangePhysicsScatter.tsx` | Log-scale size vs cycle-time scatter with quadrant summaries and clickable points. |
| `client/src/components/WorkspaceVelocityChart.tsx` | Weekly merged PR velocity chart with selectable ISO week columns that open evidence. |
| `client/src/components/ReleaseShockwaveTimeline.tsx` | Tag-stream release timeline showing short follow-up intervals and annotation tags. |
| `client/src/components/CommitParticipationChart.tsx` | 52-week owner vs community commit participation chart. |
| `client/src/components/MomentumBadge.tsx` | Non-color prior-window momentum indicator badge. |
| `client/src/components/CreateObjectiveForm.tsx` | Shared objective create/edit form. |
| `client/src/components/PrSizeBucketsList.tsx`, `PaginationBar.tsx`, `ProvenanceBadge.tsx` | Shared display primitives used across tabs. |
| `client/src/components/icons.ts` | Central Phosphor icon imports and `IconContext` defaults. |
| `client/src/lib/format.ts` | Date, compact number, size, duration, delta, and sync feedback formatters. |
| `client/src/lib/dossierExport.ts` | Markdown and JSON repository dossier serialisation and download. |
| `client/src/lib/webPlatform.ts` | Feature detection, `<dialog closedby="any">` fallback, backlight dismissal, and lazy loading of `@oddbird/popover-polyfill` and `interestfor`. |
| `client/src/types/api.ts` | Client-side contracts mirroring server response shapes. |

### UI state and caching

React Query keys are `['repositories', windowDays, excludeBots]`, `['rate-limit']`, and `['analytics', repositoryId, filters]`. The stale time is 30 seconds and retries are capped at one. Sync and intel mutations invalidate analytics, repositories, and rate-limit queries so UI cards, headers, and charts stay on the same data revision.

The workspace deliberately keys `LazyWorkspaceView` by `repositoryId` so tab filters and local drawer state reset when switching repositories. Filters that are global (`windowDays`, `excludeBots`) live in `App`; repository-specific filters (`tagStream`, `includePrereleases`) live in `WorkspaceView`. Dossier export works from current analytics data and opens in a native dialog with copy/download actions.

Styling uses Tailwind CSS v4 with semantic CSS variables (`--sp-*`) in `client/src/index.css`. Fonts are bundled through `@fontsource-variable`, not loaded from a CDN. The Vite build splits React and React Query into stable chunks via `manualChunks` in `client/vite.config.ts`.

## Persistence and scripts

- `server/src/scripts/seed.ts` upserts three preseeded profile snapshots from `server/src/seeds/preseededSnapshots.json`, sets `isPreseeded: true`, inserts default objectives with `$setOnInsert` so manual edits survive re-seeding, and creates one baseline snapshot only when none exists.
- `server/src/scripts/capturePreseededSnapshots.ts` captures public GitHub data for the three profiles. `--enrich-intel` updates extended intel in the existing snapshot file. It uses `dotenv.config()` and optional `GITHUB_TOKEN`.
- Both scripts reuse `repositoryPersistence.ts` helpers so seed and live sync write the same shapes and indexes.

## Build, scripts, and deployment

| Command | What it does |
|---|---|
| `npm test` (root) | Runs `server` Vitest then `client` Vitest. |
| `npm run build` (root) | Builds server TypeScript and copies seed JSON into `dist/seeds`, then builds client with `tsc -b && vite build`. |
| `npm run seed` (root) | Runs compiled `server/dist/scripts/seed.js`; run `npm run build` first. |
| `npm start` (root) | Runs `node server/dist/index.js`. Set `NODE_ENV=production` or `SERVE_STATIC=true` to serve the built client. |
| `npm --prefix server run dev` | Starts API with `tsx watch`. |
| `npm --prefix client run dev` | Starts Vite dev server on port 5173 with `/api` proxy to port 5000. |
| `npm --prefix server run typecheck` / `client` | TypeScript check without emit. |
| `npm --prefix server run capture-seeds` | Refreshes preseeded snapshots from GitHub. |

CI in `.github/workflows/ci.yml` has two Node 22 jobs. The server job runs `npm ci`, typecheck, build, and Vitest. The client job runs `npm ci`, typecheck, Vitest, and production build. `Procfile` starts the single server process. In production the server serves both `/api/v1` and the built SPA from `client/dist`, so no separate frontend origin is needed.

## Conventions

- **Strict TypeScript.** Both packages enable `strict` and `noUncheckedIndexedAccess`. No `any` types or suppression comments in application code.
- **ESM boundaries.** Server source uses NodeNext imports with `.js` extensions; client source uses bundler resolution with `.ts`/`.tsx` extensions.
- **Thin routes, typed services.** Route handlers validate and translate HTTP. Business decisions stay in services. Pure math and parsing live in `domain/`.
- **Boundary validation.** Zod parses requests, env vars, and GitHub payloads. Internal functions trust typed inputs.
- **No hidden writes on reads.** `GET /analytics` computes from stored records. GitHub network access happens on register, sync, or explicit intel refresh only.
- **Stable identifiers.** Upserts key on repository ID plus GitHub PR number, release ID, or release ID for annotations. Seed and sync share those helpers.
- **Accessibility.** Semantic landmarks, skip link, labelled tab controls with `aria-selected`, native dialogs for focus trapping, and explicit `role="status"` live regions for sync and export feedback.

## Where to change things

| If you want to... | Start here |
|---|---|
| Add or change a metric | `server/src/domain/provenance.ts`, `server/src/services/AnalyticsCalculatorService.ts`, then the matching tab/component and tests. |
| Add an endpoint | Add a Zod schema in `server/src/validation/schemas.ts`, a service method, a handler in `server/src/routes/api.ts`, and a client method in `client/src/api/client.ts`. |
| Add a collection or field | Update the Mongoose model in `server/src/models/`, mapping helpers in `repositoryPersistence.ts`, and document it in [data-model.md](data-model.md). |
| Change sync behavior | `WorkspaceCrudService.syncRepository()`, `GitHubAdapterService.fetchPaginatedList()`, and the integration mock in `server/src/__tests__/api.integration.test.ts`. |
| Change the landing screen or workspace | `client/src/components/ComparisonView.tsx`, `WorkspaceView.tsx`, `WorkspaceTickerHeader.tsx`, and tabs under `client/src/components/tabs/`. |
| Change deployment behavior | `server/src/index.ts`, `server/src/app.ts`, `package.json`, `Procfile`, and `.github/workflows/ci.yml`. |

For Code0-assisted workflow notes and the pagination bug found during review, see [code0-usage.md](code0-usage.md).
