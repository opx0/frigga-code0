# ShipTrace

ShipTrace is a MERN-stack GitHub delivery analytics workspace. It measures observable delivery signals, links every metric to its source pull requests or releases, and keeps production deployment reliability separate from repository metadata.

| Artifact | Link |
|---|---|
| Live application | [frigga.opxz.dev](https://frigga.opxz.dev) |
| Live API health | [`GET /api/v1/health`](https://g7ltn9zp79lrvs2b.67f.lambda-web.ap-south-1.on.aws/api/v1/health) |
| Public repository | [github.com/opx0/frigga-code0](https://github.com/opx0/frigga-code0) |
| CI status | [![ShipTrace CI](https://github.com/opx0/frigga-code0/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/opx0/frigga-code0/actions/workflows/ci.yml) |
| Codebase documentation | [docs/](docs/README.md) — codebase guide, API reference, data model, testing, deployment, and Code0 notes |

## 1. Executive summary

AI coding assistants speed up commit and pull request creation, so raw counts like lines changed or commit totals no longer indicate engineering health. ShipTrace connects repository metrics to the pull requests, release tags, CI check runs, and team notes behind them.

Instead of assigning grades across teams, the landing screen compares three engineering profiles with different delivery constraints. You can inspect preseeded snapshots offline without GitHub credentials, or register any public repository slug to sync and annotate it in MongoDB. Every metric carries a provenance label so repository activity is never presented as production reliability.

## 2. Problem statement and industry context

Writing code has become cheaper than reviewing, verifying, and operating it. In DORA's *State of AI-assisted Software Development* survey, 90% of technology respondents reported using AI at work and over 80% expected higher individual productivity, yet higher AI adoption correlated with both higher delivery throughput and higher delivery instability. Separately, DORA's *Impact of Generative AI in Software Development* report associated a 25% rise in AI adoption with a 1.5% drop in delivery throughput and a 7.2% drop in delivery stability.

Existing DORA tools cover two extremes. Google's **Four Keys** project required Terraform, Cloud Build, BigQuery, and Grafana, and is now archived as read-only. Self-assessment tools like the **DORA Quick Check** rely on manual questionnaires rather than live repository history.

ShipTrace runs locally or on a single web process with MongoDB and Node.js. Register any public GitHub repository to measure observable pull request, release, and CI signals, record team objectives and release classifications, and trace every number to its source records without inventing production uptime or incident metrics.

## 3. Target engineering profiles

ShipTrace seeds three public repositories from timestamped snapshots so you can compare different engineering environments right away:

| Repository | Engineering profile | Context | Investigative question |
|---|---|---|---|
| `vitejs/vite` | Established Ecosystem | Mature frontend build tool with monorepo release streams (`core`, `plugin-legacy`, `create-vite`) and steady contributor volume. | What does steady, sustained delivery look like at ecosystem scale? |
| `gelenmedya/rustyfiles` | AI-Assisted Development | Solo-built Rust desktop application with a native Swift macOS app, heavy AI coding assistance, and over 4,000 automated pre-push tests. | What verification discipline accompanies rapid AI-assisted iteration? |
| `nvdriver/nvdriver` | Hardware-Sensitive Development | Coordinated AI-assisted Rust Linux kernel GPU driver with hardware compatibility matrices, offline validation, and hardware recovery risks. | How do teams validate large-scale changes when failure modes are costly? |

## 4. Analytical framework and metric provenance

ShipTrace computes 19 metrics across four observable repository areas and marks a fifth area, Production Stability, as unavailable without external telemetry. Every metric returned by the API includes its sample size, data source, status, provenance label, and boundary definition.

| Analytical area | Signals measured | Provenance label | Data source | Boundary note |
|---|---|---|---|---|
| Delivery Velocity | Median and p90 PR cycle time, merged PR throughput, PR rejection rate, release intervals per tag stream, prior-window momentum deltas | `Observed` | GitHub PR timestamps from creation to merge and release publish dates | PR cycle time is not production change lead time. GitHub releases are not production deployments. |
| Change Characteristics | Median PR size, line additions, line deletions, changed files, XS to XL PR size buckets | `Observed (Sampled)` | Individual PR detail enrichment capped at the latest 15 merged PRs | Sampled to stay within unauthenticated GitHub REST quotas. |
| Corrective Activity | Revert-pattern PRs, rapid follow-up releases (`≤24h`), manual hotfix or rollback release annotations | `Heuristic / Annotated` | Title, branch, and label patterns, release timestamps, and MongoDB release annotations | Reverts, rapid releases, and hotfix labels are corrective repository signals, not confirmed production outages. |
| Verification Evidence | CI check-run pass rate on enriched PR head commits, zero-extra-call review rigor (`selfMergedPrRatePct`, `uncommentedMergeRatePct`), documented release rate, top-1 contributor share | `Observed / Annotated` and `Observed (Sampled)` | GitHub commit `check-runs` API, `/pulls/:number` merge and comment fields, release bodies, `/contributors`, and team notes | Passing CI checks and PR comment counts do not establish production reliability. |
| Production Stability | Deployment rework rate and failed deployment recovery time | `Requires Deployment Telemetry` | No deployment pipeline or incident system connected | Returned as `unavailable` rather than approximated from repository proxies. |

### Measurement distinctions

The UI and every API provenance payload display five rules:

1. GitHub release frequency is not production deployment frequency.
2. PR cycle time is not end-to-end production change lead time.
3. A reverted PR or commit is not proof of a failed production deployment.
4. A manual hotfix annotation is not confirmed production deployment rework.
5. Passing CI checks do not establish production reliability.

### Statistical and data hygiene rules

- **Medians and percentiles over averages.** Cycle time (p50 and p90), release intervals, and diff sizes use `computePercentile` so stale or outlier PRs do not skew baselines.
- **Merged-only cycle time.** Closed PRs without `mergedAtGh` stay out of cycle-time math and appear separately in `closedUnmergedInWindow` and `prRejectionRatePct`.
- **Bot exclusion toggle.** Accounts matching `authorType === 'Bot'`, `*[bot]`, or known automation logins such as Dependabot and Renovate can be filtered in or out while reporting `excludedBotPullRequests`.
- **Monorepo tag streams.** `parseTagStream` groups release tags by prefix (`core`, `@scope/pkg`, `plugin-legacy`, `cli`) so package releases do not distort core cadence calculations.
- **Insufficient sample handling.** Windows with fewer than 5 merged PRs return `insufficient_sample` instead of computing unstable baselines.
- **Prior-window momentum and integer bus factor.** Bounded time windows compare cycle time, throughput, and release intervals against the immediately preceding window of equal length, while contributor analysis computes both `Top-1`/`Top-3` shares and the integer `>50%` PR and commit Bus Factor.

## 5. Features

- **Engineering profile comparison view.** Compare preseeded repositories side by side, adjust window (`30d` to `All`) and bot filters, sort the metric matrix (including the Bus Factor column and cycle-time momentum indicator), or import any public GitHub `owner/repo`.
- **Persistent workspace ticker header (`WorkspaceTickerHeader`).** Displays repository footprint (stars, forks, open issues, repo size, license, archived and fork badges, proportional language bar), auto-computed risk, bus-factor, and actionable self-merged chips, global filters (`30d` to `All`, tag stream, bot toggle, prereleases), conditional `ETag` sync, and one-click Markdown/JSON dossier export (with Momentum and Bus Factor sections).
- **Six-tab repository workspace.**
  1. **`Overview`.** Four-metric KPI strip with prior-window momentum deltas (`MomentumBadge` using non-color direction icons and `windowLabel`, handling `insufficient` and `All` states cleanly), 5-mode interactive chart switcher (`PR Velocity`, `Size × Cycle` 2D scatter quadrant, `Commit Cadence`, `PR Size Tiers`, and `Release Gaps`), right-hand Objectives, Bus-Factor, and Active Flags rail, and single-line DORA stability boundary bar.
  2. **`Code Flow & PRs`.** `p50` vs. `p90` tail cycle time, PR rejection rate, clickable log-scale `PR Size × Cycle Time` 2D scatter quadrant opening PR evidence, live Open PR Queue health, sampled change magnitude, and unified merged/open PR ledger.
  3. **`Releases & Shipping`.** Stream-grouped Release Shockwave Timeline highlighting `≤24h` rapid follow-ups and `Hotfix`/`Rollback` tags where clicking any node opens release evidence in the Evidence Drawer, paginated 10-row release ledger, and slide-over MongoDB annotation drawer.
  4. **`Verification, CI & Hygiene`.** GitHub Actions workflows and median run duration, sampled PR head check runs, zero-extra-call Review Rigor metrics (`selfMergedPrRatePct`, `uncommentedMergeRatePct`) extracted from `/pulls/:number` with `statusReason` guidance when `no_data`, community profile hygiene checklist with fork-safe `N/A (Fork)` handling, `CODEOWNERS`, and branch protection signal.
  5. **`Contributors & Issues`.** True integer `>50%` PR and commit Bus Factor tiles with provenance badges, top window author share, and `"Load contributors intel"` prompt when commit data is unloaded, `Top-1`/`Top-3` contributor commit share, 52-week Owner vs. Community `/stats/participation` split (safe on ≥10k-commit repositories), and issue backlog pressure with median close time and bug-labeled share.
  6. **`Team Governance & History`.** Delivery Objectives CRUD (including `top_contributor_share_pct`), append-only `SyncSnapshot` drift delta table, and exportable Markdown/JSON repository dossier including `selfMergedPrRatePct`, `uncommentedMergeRatePct`, `momentum`, and `busFactor`.
- **Lazy per-tab GitHub intelligence.** Load open PR queues, GitHub Actions workflow runs, community health profiles, contributor commit shares, and issue responsiveness on demand (`POST /api/v1/repositories/:id/intel`), cached in MongoDB with a 15-minute freshness window.
- **Evidence drilldown drawer.** Click any inspectable metric, scatter point, Shockwave release node, size tier, tag stream, or chart week to view the backing pull requests or releases with search, merger attribution (`mergedByLogin` and `"Self-merged"` chip), combined comment counts, `"Not captured, re-sync"` markers for legacy rows, conditional `"Self-merged only"` and `"No comments"` quick filters, CI status chips, and outbound GitHub links.
- **Delivery objectives.** Create, update, and delete target thresholds for `median_pr_cycle_time_hours`, `release_interval_days`, `median_pr_size_lines`, `ci_pass_rate_pct`, or `top_contributor_share_pct`, evaluated live as `pass`, `breach`, or `insufficient_data`.
- **Release annotations.** Classify releases as `Normal`, `Hotfix`, `Rollback`, or `Investigation` with team notes stored separately from `releases` so GitHub syncs never overwrite team context.
- **Conditional ETag sync, quota-safe pagination, and quota visibility.** Send `If-None-Match` conditional requests (`HTTP 304`) when data has not changed, keep the previous ETag and mark the sync `partial` when quota or page limits truncate PR/release pagination so a later sync backfills missing pages, isolate enrichment rate limits from base snapshots, and track live GitHub core quota status.

## 6. Scope contract

| Priority | Capability | Decision |
|---|---|---|
| P0 | Repository registration, re-sync, and cascade deletion | Built |
| P0 | GitHub closed PR and release sync via paginated REST endpoints | Built |
| P0 | MongoDB persistence with idempotent `bulkWrite` upserts and compound unique indexes | Built |
| P0 | Pure analytics engine for velocity, sampling, and objective evaluation | Built |
| P0 | Provenance badges and accessible boundary popovers on every metric | Built |
| P0 | Preseeded snapshots for three engineering profile repositories | Built |
| P0 | CRUD workflows for Delivery Objectives and Release Annotations | Built |
| P0 | Automated analytics unit tests and isolated API integration tests | Built |
| P1 | Latest-15 merged PR diff, review-rigor, and CI check-run enrichment | Built |
| P1 | Revert, rapid-release, hotfix, and linked `#PR` corrective heuristics | Built |
| P1 | Conditional `ETag` caching, lazy per-tab intel, and GitHub rate-limit tracking | Built |
| P2 | Webhooks, tunneling, background polling workers, and external deployment telemetry | Excluded |

## 7. Technologies used

| Layer | Technology | Role |
|---|---|---|
| Frontend | React 19, Vite, Tailwind CSS v4, TanStack React Query, `@phosphor-icons/react` | Two-view dashboard, server-state caching, direct-path Phosphor icons, native `<dialog>` overlays, and feature-detected popover polyfills |
| Backend | Node.js, Express.js, Zod | 16 REST routes under `/api/v1`, Zod validation at the HTTP and GitHub API boundaries, and centralized JSON error handling |
| Database | MongoDB, Mongoose | Eight collections with compound unique indexes and idempotent bulk writes |
| Testing and tooling | Vitest, Supertest, `mongodb-memory-server`, Docker Compose, GitHub Actions | Pure unit tests, in-memory HTTP and MongoDB integration tests, React component tests, local database container, and CI |

## 8. Architecture overview

ShipTrace separates transport, validation, domain logic, and persistence:

1. **Client (`client/`).** React Query caches API responses per filter set and lazy-loads `WorkspaceView`. `client/src/lib/webPlatform.ts` manages native `<dialog closedby="any">` modals via `useModalDialog` and loads `@oddbird/popover-polyfill` and `interestfor` only when missing. Shared UI modules (`CreateObjectiveForm`, `CommitParticipationChart`, `PrSizeBucketsList`, `PaginationBar`, `lib/format.ts`, `lib/dossierExport.ts`) remove duplication across the six workspace tabs.
2. **HTTP boundary (`server/src/routes/api.ts` and `server/src/validation/schemas.ts`).** Express validates route params, queries, and bodies with Zod across 16 endpoints and forwards failures to `server/src/middleware/errorHandler.ts` for uniform `{ ok, error }` JSON responses.
3. **Services (`server/src/services/`).** `GitHubAdapterService` handles paginated REST requests, `ETag` headers, Zod response parsing, and rate-limit tracking. `AnalyticsCalculatorService` computes all 19 metrics, distributions (including prior-window momentum deltas and integer bus factor), objectives, and evidence payloads in memory with no I/O. `WorkspaceCrudService` orchestrates CRUD, sync error isolation, lazy `/intel` refreshes, and cascade deletes, sharing MongoDB upsert and record-mapping helpers with `scripts/seed.ts` through `repositoryPersistence.ts`.
4. **Domain helpers (`server/src/domain/`).** `types.ts` defines the domain contracts. `provenance.ts` defines `MEASUREMENT_DISTINCTIONS`, sample bounds, `OBJECTIVE_METRIC_META`, and `METRIC_DEFINITIONS`. `stats.ts` exports `roundTo`, `computePercentile`, and `computeMedian`. `tagStream.ts` exports `computeCycleTimeHours`, `isBotAccount`, `parseTagStream`, `extractLinkedPrNumbers`, and `isRevertPullRequest`.
5. **MongoDB collections (`server/src/models/`).**

Developer documentation for the implementation lives in [docs/](docs/README.md): the [codebase guide](docs/codebase.md) covers request flow and module boundaries, the [API reference](docs/api.md) lists all 16 endpoints and error contracts, the [data model guide](docs/data-model.md) documents the eight collections and indexes, [testing.md](docs/testing.md) explains the suite, and [deployment.md](docs/deployment.md) covers runtime and hosting.

![ShipTrace system architecture showing the client, Express boundary, pure analytics core, GitHub adapter, eight MongoDB collections, and the CI pipeline](docs/architecture.svg)

| Collection | Responsibility | Key integrity rule |
|---|---|---|
| `repositories` | Tracked repository metadata, profile context, ETags, sync status, rate limit | Unique normalized `fullName` index |
| `pull_requests` | Base PR records from closed PR list endpoints | Compound unique index on `{ repositoryId, number }`; index on `{ repositoryId, mergedAtGh: -1 }` |
| `pr_enrichments` | Diff counts, zero-extra-call review-rigor fields (`mergedByLogin`, `isSelfMerged`, `commentsCount`, `reviewCommentsCount`), and CI check-run summaries for latest 15 merged PRs | Compound unique index on `{ repositoryId, prNumber }` |
| `releases` | GitHub releases and parsed monorepo tag streams | Compound unique index on `{ repositoryId, githubReleaseId }`; index on `{ repositoryId, publishedAtGh: -1 }` |
| `release_annotations` | Team classifications (`Normal`, `Hotfix`, `Rollback`, `Investigation`) and notes | Compound unique index on `{ repositoryId, githubReleaseId }`, isolated from release syncs |
| `delivery_objectives` | Repository targets evaluated live against computed metrics | Compound unique index on `{ repositoryId, metricKey }` |
| `repo_intels` | Cached lazy intelligence per repository (open PR queue, verification evidence, contributors and issues) | Unique `repositoryId`, refreshed per section with a 15-minute freshness window |
| `sync_snapshots` | Append-only baseline metrics captured after each sync | Index on `{ repositoryId, capturedAt: -1 }` |

## 9. User workflows

ShipTrace opens directly to the **Engineering Profile Comparison** view with no login gate. From the sidebar or workspace bar, switch window spans (`30d` to `All`), toggle bot filtering, inspect the four analytical areas, sort repositories by delivery metric, or register a public repository URL or `owner/repo` slug.

Select any repository card to open the **Repository Detail Workspace**, headed by `WorkspaceTickerHeader` (repository footprint, language bar, risk, bus-factor, and self-merged chips, global `30d`–`All`/stream/bot/prerelease filters, sync, and Markdown/JSON dossier export) and organized into six tabs (`Overview`, `Code Flow & PRs`, `Releases & Shipping`, `Verification, CI & Hygiene`, `Contributors & Issues`, and `Team Governance & History`). Click any inspectable metric, scatter point, Shockwave release node, size tier, tag stream, or chart week to open the **Evidence Drilldown** drawer with search, `"Self-merged only"` and `"No comments"` quick filters, and outbound links to GitHub.

## 10. Screenshots and demonstration

### Profile comparison view

![ShipTrace profile comparison view with three preseeded engineering profiles, shared 90-day window, delivery pillars, objective summaries, comparison matrix, and GitHub API quota](docs/screenshots/comparison-overview.png)

### Repository workspace overview and velocity charts

![ShipTrace repository workspace for vitejs/vite showing velocity metrics, weekly PR throughput chart, monorepo release streams, and sampled PR size distribution](docs/screenshots/repository-workspace.png)

### Repository workspace governance, boundaries, and delivery objectives

![ShipTrace workspace sections for corrective activity, verification evidence, unavailable production stability cards, and delivery objectives](docs/screenshots/workspace-objectives.png)

### Responsive mobile layout

![ShipTrace comparison view on a narrow mobile viewport](docs/screenshots/mobile-comparison.png)

### Demonstration note

The live workspace is hosted at [frigga.opxz.dev](https://frigga.opxz.dev) (AWS Amplify frontend backed by AWS Lambda Web Functions at [`https://g7ltn9zp79lrvs2b.67f.lambda-web.ap-south-1.on.aws/api/v1`](https://g7ltn9zp79lrvs2b.67f.lambda-web.ap-south-1.on.aws/api/v1/health) and MongoDB Atlas). The four application screenshots above were captured from the seeded application running locally on 2026-12-27; to run locally, follow Sections 11–12. The two Code0 review captures are in [docs/code0-usage.md](docs/code0-usage.md).

## 11. Setup and installation

### Prerequisites

- Node.js 22.x and npm 10+ (configured in root [package.json](package.json) and `.github/workflows/ci.yml`)
- Docker Desktop or Docker Compose for local MongoDB, or a MongoDB Atlas connection string
- Optional GitHub Personal Access Token to raise the REST API quota from 60 to 5,000 requests per hour

### Environment variables

Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`. Every variable has a fallback default in `server/src/config/env.ts` or `client/src/api/client.ts`:

| Scope | Variable | Default | Description |
|---|---|---|---|
| Server | `PORT` | `5000` | HTTP listen port |
| Server | `MONGODB_URI` | `mongodb://127.0.0.1:27017/shiptrace` | MongoDB connection string |
| Server | `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin in development |
| Server | `GITHUB_TOKEN` | Empty string | Optional GitHub PAT for higher API quotas |
| Server | `NODE_ENV` | `development` | Runtime mode; `production` enables serving `client/dist` in `server/src/index.ts` |
| Server | `SERVE_STATIC` | `false` | Set to `true` to serve `client/dist` outside `NODE_ENV=production` |
| Client | `VITE_API_BASE_URL` | `/api/v1` | Backend API base URL (`http://localhost:5000/api/v1` in `client/.env.example`) |

### Installation steps

1. Start MongoDB with Docker Compose, or set a remote `MONGODB_URI` in `server/.env`:
   ```bash
   docker compose up -d
   ```
2. Install server dependencies and copy environment defaults:
   ```bash
   cd server
   cp .env.example .env
   npm install
   ```
3. Seed the three timestamped snapshots from `server/src/seeds/preseededSnapshots.json`:
   ```bash
   npm run seed
   ```
4. Install client dependencies and copy environment defaults:
   ```bash
   cd ../client
   cp .env.example .env
   npm install
   ```

## 12. Running the application

Start the backend API from `server/`:

```bash
cd server
npm run dev
```

Confirm API readiness at `GET http://localhost:5000/api/v1/health`. In a second terminal, start the frontend dev server from `client/`:

```bash
cd client
npm run dev
```

Open `http://localhost:5173`. Run all automated checks from the repository root:

```bash
npm test
```

### Single-app Heroku deployment

Root [package.json](package.json) and [Procfile](Procfile) serve both `client/dist` and the Express `/api/v1` backend from one web process:

```bash
heroku create your-shiptrace-app
heroku config:set NODE_ENV=production MONGODB_URI="mongodb+srv://..."
heroku config:set GITHUB_TOKEN="ghp_..."
git push heroku main
heroku run npm run seed
```

## 13. Testing and verification

### Automated coverage

The current automated suite contains **28 tests**: 26 server tests across 3 files (18 analytics, 7 integration, 1 seed) and 2 client tests in 1 file.

- **Pure analytics and parser unit tests (`server/src/__tests__/analyticsCalculator.test.ts`).** 18 tests covering `computeMedian`, `computePercentile`, `roundTo`, `parseGitHubRepoIdentifier`, exclusion of closed unmerged PRs, the 5-PR minimum sample guard, bot exclusion, monorepo tag streams, zero and single-release guards, 15-PR enrichment caps, zero-extra-call review-rigor metrics (`selfMergedPrRatePct`, `uncommentedMergeRatePct`), prior-window momentum deltas, integer `>50%` PR and commit bus factor, revert heuristics and linked `#PR` extraction, objective `pass`/`breach` evaluation, rapid `≤24h` follow-up releases, release evidence intervals, and unavailable stability metrics.
- **API and persistence integration tests (`server/src/__tests__/api.integration.test.ts`).** 7 tests against `mongodb-memory-server` and Supertest covering `/api/v1/health`, `/api/v1/rate-limit`, CRUD for repositories, objectives, and release annotations, Zod `400` validation errors, malformed ID handling, conditional `ETag` 304 responses, lazy per-tab intelligence (`POST /api/v1/repositories/:id/intel`) and fork `N/A (Fork)` handling, sync snapshot persistence, cascade deletes across all eight collections, partial enrichment rate-limit recovery, quota-truncated pagination preserving the prior ETag and backfilling missing pages on retry, static SPA serving with JSON `404` for unknown API routes, and AWS Lambda HTTP endpoint binding/connection-readiness parsing.
- **Preseeded snapshot test (`server/src/__tests__/seed.test.ts`).** 1 test clearing all eight collections and verifying exact idempotent counts across `vitejs/vite`, `gelenmedya/rustyfiles`, and `nvdriver/nvdriver` (3 repositories, 600 PRs, 183 releases, 45 enrichments, 6 default objectives, 3 intel docs, 3 sync snapshots).
- **Frontend component and flow tests (`client/src/__tests__/App.test.tsx`).** 2 tests verifying comparison rendering, quick-fill input, matrix sorting (including Bus Factor and cycle-time momentum), `WorkspaceTickerHeader` footprint and filters, navigation across all six workspace tabs (`Overview`, `Code Flow & PRs`, `Releases & Shipping`, `Verification, CI & Hygiene`, `Contributors & Issues`, `Team Governance & History`), chart switcher modes, Overview improved/regressed/insufficient/all-time momentum states, scatter dot and Shockwave release node drilldowns, Evidence Drawer merger/comment badges and quick filters, `no_data` `statusReason` display without Trace buttons, window and all-time Bus Factor tiles, p90 cycle time and PR rejection rate rendering, unavailable telemetry labels, window filtering with URL persistence, opening and closing `<dialog>` overlays, objective creation and delete confirmation, release annotation submission, and JSON dossier export contents (`momentum` and `busFactor`).
- **Manual and real-browser verification.** Verified in headless Chromium at desktop (`1440×900`), mobile (`390×844`), and `forced-colors` + `reduced-motion` modes across Comparison and all six workspace tabs for `vitejs/vite` (`30d`, `90d`, `All`), keyboard Tab/Enter/Escape focus return on scatter dots, and zero mobile horizontal overflow.
- **Build and type verification.** Server and client Vitest suites (26 + 2 tests), TypeScript typechecks (`tsc --noEmit`, `tsc -b --noEmit`), and production builds (`tsc`, `vite build`) pass via `npm test` and `npm run build`.

Test fixtures stay isolated inside automated test suites and `mongodb-memory-server`. The GitHub adapter is tested through an injected mock `fetch`, so no test calls live GitHub. Shipped repository baselines in `server/src/seeds/preseededSnapshots.json` come from timestamped public GitHub responses. Detailed coverage, commands, and gaps are in [docs/testing.md](docs/testing.md).

## 14. AI development experience with Code0

I used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) as a repository-aware pairing tool. Each slice followed the same loop. I framed one small goal with relevant files as context, asked Code0 to draft or diagnose, reviewed the diff line by line, and verified the change with typechecks, Vitest, Supertest, `mongodb-memory-server`, Docker, or browser checks.

The detailed write-up covers the OpenCode model route, the pstack skills I applied, and two captured Code0 reviews with their verification status: [docs/code0-usage.md](docs/code0-usage.md).

![Code0-assisted development workflow and five verified activity groups](docs/code0-workflow.svg)

| # | Activity group | What Code0 helped with | Independent verification | Outcome |
|---|---|---|---|---|
| 1 | Provenance-first analytics engine | Drafting domain types, metric contracts, boundary rules, and edge-case fixtures | `analyticsCalculator.test.ts` (18 unit tests) | 19 metrics with provenance, sample guards, momentum deltas, and explicit unavailable Production Stability |
| 2 | MongoDB persistence and idempotent sync | Auditing eight schemas, compound indexes, bulk upserts, and cascade delete paths | `api.integration.test.ts` (7 tests), `seed.test.ts` (1 test) | Idempotent re-sync and double-seed, preserved annotations/objectives, no duplicate rows |
| 3 | GitHub adapter and quota-safe sync | Review surfaced the pagination ETag overwrite bug and traced ETag/304, quota, and enrichment paths | Mocked fetch tests including quota-truncated pagination regression and backfill retry | Truncated PR/release pagination stays `partial`, keeps the previous ETag, and backfills later; base data survives enrichment rate limits |
| 4 | API contracts and React workspace | Drafting Zod schemas, error envelope, typed API calls, React Query hooks, six-tab workspace, dialog and drawer wiring | Supertest validation/routing tests, `client/src/__tests__/App.test.tsx`, typechecks, and production build | 16 endpoints with uniform errors, six accessible tabs, URL-persisted filters, objectives, annotations, and evidence drawer |
| 5 | Deterministic seeding, CI, and deployment | Scaffolding snapshot seeder, two-job CI workflow, Compose healthcheck, Procfile, and graceful shutdown | Seeder count assertions, `npm test`, `npm run build`, `.github/workflows/ci.yml`, `docker-compose.yml` | Three offline profiles, 28 automated tests green, and one-process production serving documented in [docs/deployment.md](docs/deployment.md) |

Code0 did not edit files in the two captured review sessions. I treated its findings as leads, checked the cited lines myself, and made the resulting code and test changes in this repository. The detailed narrative, model route, pstack skills, and both review screenshots are in [docs/code0-usage.md](docs/code0-usage.md).

### Key catches during Code0 review

1. **Analytics engine.** Recomputed medians and p90 values by hand against fixtures, clamped negative cycle times to zero, anchored time windows to `referenceDate ?? snapshotCapturedAt ?? lastSyncedAt ?? now`, and kept `deploymentReworkRate` and `failedDeploymentRecoveryTime` explicitly `unavailable` instead of approximating them from PR or release proxies.
2. **MongoDB persistence.** Aligned compound indexes to real query sort keys (`{ repositoryId, mergedAtGh: -1 }`, `{ repositoryId, publishedAtGh: -1 }`, `{ repositoryId, capturedAt: -1 }`), fixed bulk-write totals to sum `upsertedCount + modifiedCount`, and used `$setOnInsert` for default objectives so user edits survive re-seeding.
3. **GitHub adapter and pagination.** Added a remaining-quota pagination stop (`remaining < 5`) and switched large-repository commit history from `/stats/code_frequency` (HTTP 422 on repos with 10,000+ commits) to `/stats/participation`; treated fork `/community/profile` responses as `fork_na`; parsed GitHub responses with Zod; and fixed the Code0-reported bug where a truncated PR/release fetch advanced the stored ETag and made short history look complete. `fetchPaginatedList()` now returns `complete`/`incompleteReason`, truncated results return `etag: null`, `syncRepository()` keeps the prior ETag and marks the sync `partial`, and the new integration test verifies a retry backfills missing pages.
4. **API and deployment wiring.** Verified `server/src/index.ts` passes `staticDir` to `createApp` only when `NODE_ENV=production` or `SERVE_STATIC=true`, while `app.use('/api', notFoundHandler)` guarantees unknown `/api/*` paths always return JSON `404` instead of `index.html`.
5. **Frontend state and dialogs.** Ensured `<dialog>` close events reset React state cleanly with focus return, added the `beforetoggle` fallback for browsers lacking `popover="hint"`, keyed `WorkspaceView` by `selectedRepoId` to clear tab filters across repository switches, showed a partial-sync banner for truncated pagination, and removed duplicate objective, chart, and export code across tabs.

## 15. Known limitations

- **No production deployment or incident telemetry.** Measuring production deployment frequency, change lead time, change failure rate, and recovery time requires external pipeline and incident connectors that ShipTrace excludes.
- **Sampled change-size and CI enrichment.** Diff sizes and commit check runs inspect at most the latest 15 merged PRs per repository to stay within GitHub's 60 requests per hour unauthenticated quota.
- **Single-workspace model.** Authentication, role permissions, scheduled polling workers, and webhook listeners are out of scope.
- **Rate limits and page caps.** Repeated live syncs across several repositories without `GITHUB_TOKEN` exhaust GitHub's unauthenticated IP quota, leaving stored snapshots and quota reset timestamps intact. Base PR sync stops at 2 pages (200 PRs) and releases at 1 page (100 releases) per sync; truncated syncs now stay `partial`, keep the previous ETag, and require a later sync to backfill missing pages instead of silently looking complete.
- **No walkthrough video.** Live hosting is available at [frigga.opxz.dev](https://frigga.opxz.dev) alongside the local screenshots, and no recorded video is included.
