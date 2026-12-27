# ShipTrace testing guide

ShipTrace has two Vitest suites: a server suite that covers pure analytics, the GitHub adapter, Express routes, persistence, and seeding, and a client suite that exercises the main React workspace flow in jsdom. Tests never call live GitHub or a developer database.

## Commands

Run from the repository root:

```bash
npm test                  # server suite, then client suite
npm run build             # server tsc + seed copy, then client tsc -b + vite build
```

Run one package at a time:

```bash
npm --prefix server test
npm --prefix client test
npm --prefix server run typecheck
npm --prefix client run typecheck
```

Watch mode is available with `npm --prefix server run test:watch` and `npm --prefix client exec vitest`.

## Current coverage

At the time of writing, the suites contain **28 automated tests**: 26 server tests across 3 files and 2 client tests in 1 file.

| Suite | File | Tests | What it verifies |
|---|---|---:|---|
| Analytics and domain helpers | `server/src/__tests__/analyticsCalculator.test.ts` | 18 | `computeMedian`, `computePercentile`, `roundTo`, repository slug/URL parsing, tag-stream parsing, bot detection, revert heuristics and linked `#PR` extraction, closed-unmerged PR exclusion, the 5-PR sample guard, bot exclusion toggles, monorepo tag grouping, single/zero release guards, the 15-PR enrichment cap, objective `pass`/`breach` states, unavailable Production Stability metrics, p90 cycle time, rejection rate, rapid `≤24h` releases, review rigor, release evidence intervals, prior-window momentum deltas, and strict `>50%` integer bus factor. |
| API and persistence integration | `server/src/__tests__/api.integration.test.ts` | 7 | Health and rate-limit responses; Zod `400` validation and malformed IDs; `404` and JSON `404` for unknown API routes; repository registration, idempotent sync with `ETag` `304` responses, 15-PR enrichment cap, objective and annotation CRUD, cascade delete across all collections; lazy per-tab intel refresh and fork `N/A (Fork)` handling; partial enrichment rate-limit isolation; quota-truncated pagination preserving the previous ETag and backfilling on retry; production static SPA serving; AWS Lambda HTTP endpoint binding and database-readiness middleware behavior. |
| Preseeded snapshots | `server/src/__tests__/seed.test.ts` | 1 | Double-runs the seeder against all eight collections and asserts exact idempotent counts for `vitejs/vite`, `gelenmedya/rustyfiles`, and `nvdriver/nvdriver`, then computes analytics through the API. |
| React workspace flow | `client/src/__tests__/App.test.tsx` | 2 | Renders the comparison view, quick-fill and sorting, `WorkspaceTickerHeader` footprint and filters, all six workspace tabs, chart switcher modes, Overview momentum states, scatter and Shockwave drilldowns, Evidence Drawer review-rigor filters, `no_data` `statusReason` display, window and all-time Bus Factor tiles, p90 cycle time and rejection rate, unavailable telemetry labels, URL window persistence, `<dialog>` overlays, objective creation/deletion, release annotation submission, and JSON dossier export contents. |

The client test file also has a setup file (`client/src/__tests__/setup.ts`) that registers `@testing-library/jest-dom/vitest` matchers and dialog-related jsdom shims.

## Test infrastructure

### Server isolation

- **Analytics unit tests** call `AnalyticsCalculatorService.calculate()` directly with typed fixtures. The calculator is pure and receives a filters object, a snapshot/reference date, and stored collections, so assertions do not depend on the wall clock.
- **Integration tests** start one `mongodb-memory-server` instance per file in `beforeAll`, connect Mongoose, clear collections in `beforeEach`, and close the connection and server in `afterAll`. Supertest invokes the Express app built by `createApp()` in-process.
- **GitHub is mocked at the fetch boundary.** `makeMockGitHubFetch()` in `api.integration.test.ts` returns deterministic `Response` objects with `x-ratelimit-*` headers, ETags, Link pagination headers, and configurable failure modes. Tests inject `new GitHubAdapterService({ fetchImpl })`; no network access is required.
- **Sync recovery cases** cover:
  - second sync returning `304 Not Modified` for unchanged PRs and releases;
  - enrichment failing mid-batch without rolling back base PRs or releases;
  - a multi-page PR response stopped by the remaining-quota guard, asserting `syncStatus: "partial"`, `pullRequestsPaginationComplete: false`, a retained `null` ETag, 100 stored rows, then a retry that stores 102 rows and saves the complete ETag;
  - `parseHttpListenTarget()` for omitted, host:port, IPv6 bracket, and invalid `AWS_LAMBDA_HTTP_ENDPOINT` values, plus `ensureDatabaseConnection` middleware for `/health` and data routes when MongoDB is unreachable.
- **Seed test** reads the checked-in `server/src/seeds/preseededSnapshots.json` bundle, so it validates the shipped offline demo data rather than calling GitHub.

### Client isolation

`App.test.tsx` stubs `global.fetch` with deterministic envelope responses for repository lists, analytics, and mutations. It renders `<App />` inside a `QueryClientProvider` with retries disabled and uses Testing Library queries to drive tabs, dialogs, forms, and the evidence drawer. It asserts user-visible text and attributes rather than implementation details.

## CI gates

`.github/workflows/ci.yml` runs two Node 22 jobs on every push and pull request to `main`:

1. **Server job:** `npm ci`, `npm run typecheck`, `npm run build`, `npm test`.
2. **Client job:** `npm ci`, `npm run typecheck`, `npm test`, `npm run build`.

The root [`package.json`](../package.json) also has `npm test` and `npm run build` wrappers for local use. The latest `main` run of `ShipTrace CI` is visible from the badge in the [README](../README.md).

## Manual verification checklist

For a local end-to-end check after seeding:

```bash
curl -s http://localhost:5000/api/v1/health
curl -s "http://localhost:5000/api/v1/repositories?windowDays=90&excludeBots=true"
curl -s "http://localhost:5000/api/v1/rate-limit"
```

Then open the client, confirm the three preseeded profiles, open a workspace, switch all six tabs, change window and bot filters, refresh one lazy intel tab, create and delete an objective, annotate and delete a release annotation, and export the dossier. The screenshots in the main README and [docs/screenshots/](screenshots/) are captures from this local workflow.

## Known gaps

- There is no browser-driven end-to-end suite (Playwright/Cypress) or automated visual regression suite.
- The client has one broad flow test rather than component-level tests for every tab, chart interaction, and error state.
- Integration tests exercise the main API and persistence branches but are not exhaustive coverage of every validation branch in `server/src/validation/schemas.ts`.
- There are no load, concurrency, or multi-instance tests; the single-process deployment model and in-request sync path are untested under contention.
- Static screenshots and manual browser checks are documentation evidence, not automated assertions.
