# Code0 usage notes

I used Code0 as the review panel inside the editor on ShipTrace. It read the working tree, ran the test suites when asked, and returned findings with file and line references. I routed the model through OpenCode because I did not have reliable paid Cursor access, and I used pstack skills as the working checklist for boundaries, verification, and prose.

These notes cover that setup, the two Code0 review captures in `docs/screenshots/`, and what I checked before accepting any finding. A review is only useful if I can reproduce the claim against the files and a test run.

## Tooling and model route

The Code0 extension (`frigga.code0`, version 2.3.9) runs a repository-aware chat panel. The screenshots show its agent set to `Code-Zero` in an asks-first mode. The panel can inspect files, run shell commands, and keep a scope summary at the top of the response.

The model route is the part I changed. Both screenshots show this at the bottom of the Code0 panel:

```text
Agent: Code-Zero
AI Provider: Cursor
Model: opencode/Big Pickle
```

The provider label still says Cursor. The model slug is `opencode/Big Pickle`. That is the actual substitution I ran, not a claim that a Cursor subscription model was doing the work. Code0 stayed as the editor panel with repo context. OpenCode supplied the model route behind it, and I ran longer implementation and verification passes in an OpenCode TUI session using `DeepSeek V4.1 Flash 1214 Free`. The session is titled `Code0 evidence for MERN assessment` in the OpenCode tab list.

```mermaid
flowchart LR
    Repo["ShipTrace repo<br/>server, client, tests"]
    Code0["Code0 panel<br/>Code-Zero agent"]
    Route["OpenCode model route<br/>opencode/Big Pickle"]
    DeepSeek["OpenCode TUI session<br/>DeepSeek V4.1 Flash"]
    Pstack["pstack skills<br/>rules and principles"]
    Findings["Review findings<br/>file and line evidence"]
    Verify["Local verification<br/>Vitest, tsc, curl, browser"]

    Pstack -.-> Code0
    Pstack -.-> DeepSeek
    Repo --> Code0
    Code0 --> Route
    Route --> Findings
    Repo --> DeepSeek
    DeepSeek --> Verify
    Findings --> Verify
    Verify --> Repo
```

## Reading Cursor's implementation architecture before dropping OpenCode in

The constraint was practical. I did not have a dependable Cursor subscription to lean on for the assessment, so I read how Cursor's plugin surface was put together and moved the execution layer to OpenCode. I already had pstack installed as a Cursor plugin, and its layout is small enough to read:

- `.cursor-plugin/plugin.json` declares the plugin name, skills directory, and agents directory.
- `skills/<name>/SKILL.md` holds each skill as plain Markdown.
- `agents/` holds role prompts such as the comment reviewer.
- The `setup-pstack` skill writes model choices per role into `~/.cursor/rules/pstack-models.mdc`.

That told me what Cursor was actually providing to the workflow. Rules and skills are loaded instructions. Subagents are scoped workers, often read-only. Model routing picks a model per role. None of those need a paid Cursor seat if the host agent supports instructions, shell and file tools, child sessions, and provider selection.

OpenCode exposes the same primitives. It has a terminal agent loop, file edits, shell commands, subagent sessions, worktree support, and a model provider picker. So I kept Code0 as the repo-aware review surface, pointed its model picker at `opencode/Big Pickle`, and moved the longer agent runs to OpenCode with the free DeepSeek model. I kept the pstack skills on disk in their standard Markdown form and applied them as working rules instead of wiring the project to a Cursor subscription.

```mermaid
flowchart TB
    A["pstack Cursor plugin on disk"] --> B["Read how it is put together<br/>plugin manifest, skills, agents, model rules"]
    B --> C{"Does the workflow need<br/>a paid Cursor seat?"}
    C -->|"No"| D["Map the same pieces to OpenCode<br/>model route, skills, subagents, worktrees"]
    D --> E["Keep Code0 as the editor review panel"]
    D --> F["Run longer work in OpenCode<br/>with DeepSeek V4.1 Flash"]
    E --> G["Route Code0 model to<br/>opencode/Big Pickle"]
```

What I did not copy was the Cursor-only packaging. The rules files, model mapping, and plugin manifest were reference points. The working method moved with me because it lives in Markdown and shell commands.

## pstack skills I used

I did not run the whole stack as an autonomous mode. I pulled individual skills and principles that fit the kind of work in this repo.

| Skill | What it changed in ShipTrace |
|---|---|
| `/how` and `/architect` | Traced the analytics, persistence, and adapter boundaries before edits. Kept `AnalyticsCalculatorService` free of network and database code and kept `GitHubAdapterService` responsible for the GitHub edge. Also used the same reading approach on the pstack plugin layout before swapping the model route. |
| `principle-boundary-discipline` | Validated env vars, Express input, and GitHub responses at their boundaries with Zod. Internal services take typed inputs instead of re-checking every field. |
| `principle-prove-it-works` | Treated a passing typecheck as necessary but not enough. Checked seeded data in MongoDB, ran Supertest integration cases, hit `/api/v1/health`, and loaded the built UI in a browser. |
| `principle-type-system-discipline` | Kept shared domain types in `server/src/domain/types.ts`. No `any` types and no type suppressions in application code. |
| `principle-guard-the-context-window` | Gave Code0 narrow scopes on purpose. One review covered the current tree for bugs. The other audited `server/src/models/` plus `WorkspaceCrudService.ts`. Separate subagent sessions handled isolated slices instead of filling one context with every file. |
| `/tdd` | Added focused regression tests around ETag `304` responses, quota-truncated pagination and backfill, fork `N/A` handling, partial enrichment rate limits, cascade deletes, and seed idempotency. |
| `/unslop` | Rewrote README and UI prose into direct sentences with concrete numbers and file names. Removed filler and formulaic phrasing. |
| `show-me-your-work` | Kept evidence attached to findings. Each Code0 claim points to `file:line` and a test command, and the two panel captures keep the original scope wording. |

## The review loop

The two captures below both came from short prompts with explicit scope. Code0 responded with command runs, a scope section, and findings grounded in the current tree.

```mermaid
sequenceDiagram
    autonumber
    participant Me as Developer
    participant Code0 as Code0 panel
    participant Model as OpenCode route
    participant Repo as Repo and tests

    Me->>Code0: Give scope and exact paths
    Code0->>Model: Send repo context and question
    Model-->>Code0: Plan and shell commands
    Code0->>Repo: Run server and client suites
    Repo-->>Code0: Exit status and test summary
    Code0-->>Me: Scope, commands, findings with file:line
    Me->>Repo: Re-read cited lines and re-run checks
    alt Confirmed bug
        Me->>Repo: Add regression test, fix, re-run suite
    else Audit or design note
        Me->>Repo: Keep as evidence or document the limit
    end
```

Code0 did not edit files in either review. Its response says so explicitly. I treated each finding as a lead to verify, not as a patch to apply.

## Capture 1: pagination can lose data and then look complete

![Code0 bug review of the current ShipTrace working tree](screenshots/code0-pagination-review.png)

Prompt: `look for bugs in codebase frigga-code0`.

Code0 checked the current working tree and ran both suites. At capture time it reported 3 server test files with 14 tests passed and 1 client test file with 1 test passed. It made no code changes.

The top finding was a high severity pagination bug. The panel traced three places:

- `fetchClosedPullRequests` in `server/src/services/GitHubAdapterService.ts` and `fetchReleases` in the same file stop paging when `x-ratelimit-remaining` drops below 5. They still return `notModified: false`, the first page ETag, and whatever rows were collected.
- `syncRepository` in `server/src/services/WorkspaceCrudService.ts` treats that response as a normal successful fetch. It stores the returned ETag and upserts only the rows from the partial response.
- Enrichment status then decides whether the repository is `synced` or `partial`. A truncated PR or release list can still be marked synced if enrichment succeeds.

I checked the lines and reproduced the logic by reading the current tree. The finding is real. A partial first page gets saved with a fresh ETag. On the next sync GitHub can return `304 Not Modified` for that same ETag, so the missing pages never get fetched. The stored history looks complete while it is short.

Current-tree locations are `GitHubAdapterService.ts:579-637` for `fetchPaginatedList`, `GitHubAdapterService.ts:722-769` for `fetchClosedPullRequests` with `minRemainingToContinue: 5` at line 738, and `WorkspaceCrudService.ts:348-440` for `syncRepository`. The ETag write is at `WorkspaceCrudService.ts:381`, and sync status is set at line 409. Line numbers in the screenshot are from the tree Code0 saw at capture time.

**Status: verified and fixed after the capture.** I reproduced the overwrite path against the cited lines, then implemented the fix in four parts:

1. `ConditionalResult` in `server/src/services/GitHubAdapterService.ts` now carries `complete` and `incompleteReason`. `fetchPaginatedList()` sets `complete: false` when the quota guard (`remaining < 5`) or the `maxPages` cap stops with another Link page available, and returns `etag: null` for that truncated result. Metadata responses and `304` responses return `complete: true`.
2. `syncRepository()` in `server/src/services/WorkspaceCrudService.ts` still upserts rows already collected, but advances `prEtag` or `releasesEtag` only when the matching pagination is complete. On a truncated response it keeps the previous ETag, appends a note such as `PR history incomplete (...)`, marks `syncStatus: "partial"`, and returns `pullRequestsPaginationComplete` / `releasesPaginationComplete` in the sync summary.
3. The TypeScript client summary in `client/src/types/api.ts` includes both completeness flags, and `client/src/components/WorkspaceTickerHeader.tsx` shows a `Partial sync:` status banner when `syncStatus === 'partial'` with the stored note.
4. `server/src/__tests__/api.integration.test.ts` now has the regression test `keeps the prior ETag on truncated pagination and backfills missing PR pages on retry`. It simulates a 100-item first page with a next-page link and quota `remaining: 4`, asserts `syncStatus: "partial"`, `pullRequestsPaginationComplete: false`, `prEtag: null`, and 100 stored rows, then retries and asserts 102 stored rows and the complete ETag.

This is the concrete outcome from the Code0 finding: the first sync no longer makes a short history look complete, the stored ETag waits until all pages arrive, and the UI reports the partial state honestly until the backfill succeeds.

## Capture 2: schema and upsert audit

![Code0 audit of models and WorkspaceCrudService](screenshots/code0-schema-audit.png)

Prompt: an audit of `server/src/models/` and `server/src/services/WorkspaceCrudService.ts`.

This review checked the persistence layer rather than searching for bugs. The results matched the files:

| Check | Result |
|---|---|
| Compound unique indexes | 5 total: `pull_requests { repositoryId, number }`, `releases { repositoryId, githubReleaseId }`, `pr_enrichments { repositoryId, prNumber }`, `release_annotations { repositoryId, githubReleaseId }`, `delivery_objectives { repositoryId, metricKey }` |
| Single-field unique indexes | `repositories.fullName` and `repo_intels.repositoryId` |
| Non-unique sort indexes | `pull_requests { repositoryId, mergedAtGh: -1 }`, `releases { repositoryId, publishedAtGh: -1 }`, `sync_snapshots { repositoryId, capturedAt: -1 }` |
| Model registration | All 8 models exported from `server/src/models/index.ts` |

It also traced the resync path. `syncRepository` calls `bulkUpsertPullRequests` and `bulkUpsertReleases` only when the matching GitHub ETag is not `304`. Those helpers and `bulkUpsertEnrichments` in `server/src/services/repositoryPersistence.ts` use `updateOne` with filters on the natural keys (`{ repositoryId, number }`, `{ repositoryId, githubReleaseId }`, `{ repositoryId, prNumber }`), `upsert: true`, and `bulkWrite(ops, { ordered: false })`. Combined with the unique indexes, a repeated sync updates existing documents instead of duplicating them.

That audit did not produce a code change. It gave me a second check on the invariants the seed test already depends on and confirmed that release annotations stay in their own collection, outside GitHub sync overwrites.

## What I verified without Code0

The test commands are short enough to rerun on any checkout:

```bash
npm --prefix server test
npm --prefix client test
npm --prefix server run typecheck
npm --prefix client run typecheck
```

After the captures and the pagination fix, I re-ran both suites, both typechecks, and the production build. At the time of this note the server suite reports 26 tests passing across 3 files (18 analytics, 7 integration, 1 seed), the client suite reports 1 test passing, and both typechecks and `npm run build` are clean. That is 27 automated tests in total. The capture shows 14 server tests because the suite grew after that review. I also checked the seeded application through the API and in the browser, which is where the screenshots in the main README come from.

The README gaps are closed without inventing evidence: it now links the public repository, embeds the live `ShipTrace CI` badge for `main`, points to the local `/api/v1/health` endpoint, and presents the screenshots as the demonstration. There is no hosted deployment URL or recorded video, and the README says so rather than leaving placeholders. The pagination finding is fixed and covered by the regression test described above.
