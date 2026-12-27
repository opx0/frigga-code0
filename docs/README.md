# ShipTrace documentation

Start with the [README](../README.md) for the project overview, setup, screenshots, and assessment write-up. The files below go deeper into the implementation.

| Document | What it covers |
|---|---|
| [Codebase guide](codebase.md) | Repository layout, request lifecycle, server and client module boundaries, sync orchestration, analytics pipeline, conventions, and where to change things. |
| [API reference](api.md) | All 16 `/api/v1` endpoints, shared filter parameters, request and response envelopes, error codes, and client wrapper behavior. |
| [Data model](data-model.md) | Eight MongoDB collections, indexes, field responsibilities, ETag and pagination write rules, seeding, and cascade deletion. |
| [Testing guide](testing.md) | Test commands, current 26-test breakdown, isolation strategy, CI gates, manual checklist, and known coverage gaps. |
| [Deployment and operations](deployment.md) | Environment variables, local Docker MongoDB, single-process production serving, Heroku-style deployment, network controls, health checks, and operational limits. |
| [Code0 usage notes](code0-usage.md) | Model route, pstack skills, review loop, two captured Code0 reviews, the pagination finding that became a verified fix, and independent verification. |
| [Architecture diagram](architecture.svg) | System architecture overview used in the README. |
| [Code0 workflow diagram](code0-workflow.svg) | Five-step Code0 workflow and five activity groups with their verification evidence. |
| [Screenshots](screenshots/) | Application views and the two Code0 review captures. |
