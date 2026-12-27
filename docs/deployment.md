# ShipTrace deployment and operations

ShipTrace is designed to run as one Node.js web process backed by one MongoDB database. The same Express server can expose `/api/v1` alone in development or serve both the API and the built React single-page app in production. There is no separate frontend server in the production path.

## Runtime model

- **Node.js 22.x** with npm 10+ (declared in the root `package.json` and used in CI).
- **MongoDB 7** via Docker Compose locally or MongoDB Atlas in a hosted environment.
- **Single web process** from `server/dist/index.js`. `Procfile` declares `web: node server/dist/index.js`.
- **Static client** from `client/dist`. When `NODE_ENV=production` or `SERVE_STATIC=true`, `server/src/index.ts` passes `client/dist` to `createApp()`, which serves built assets and falls back to `index.html` for non-API routes. Unknown `/api/*` paths still return JSON `404 ROUTE_NOT_FOUND`.

The build writes both outputs with the root command:

```bash
npm run build
```

This runs `server` `tsc` plus copies the seed snapshot JSON into `server/dist/seeds/`, then runs `client` `tsc -b && vite build`.

## Environment variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Set `production` to enable static client serving. |
| `PORT` | No | `5000` | HTTP listen port; hosted platforms usually inject this. |
| `MONGODB_URI` | Production yes | `mongodb://127.0.0.1:27017/shiptrace` | Connection string for the persistent database. Use Atlas or another durable MongoDB when the filesystem is ephemeral. |
| `CLIENT_ORIGIN` | No | `http://localhost:5173` | Comma-separated allowlist for CORS and Helmet `connect-src`. Include the public frontend origin if the UI is hosted separately; same-origin production serving works without adding another origin. |
| `GITHUB_TOKEN` | No | Empty | Optional fine-grained/classic PAT with public-repo read access. Raises the REST quota from 60 to 5,000 requests per hour. Never commit it. |
| `SERVE_STATIC` | No | `false` | `true` serves `client/dist` even when `NODE_ENV` is not `production`. |
| `AWS_LAMBDA_HTTP_ENDPOINT` | No | Unset | Read directly from `process.env`; when set to `host:port`, the server binds HTTP first and connects MongoDB lazily for Lambda Web Adapter compatibility. |
| `VITE_API_BASE_URL` | Build-time only | `/api/v1` | Client API base URL. Set at build time if the frontend calls a different API origin; the checked-in `client/.env.example` uses `http://localhost:5000/api/v1`. |

Server env loading in `server/src/config/env.ts` reads `server/.env`, then root `.env` if present, then `process.env`, and validates values with Zod. Root `.env` and `server/.env` are gitignored.

## Local development

1. Start MongoDB:
   ```bash
   docker compose up -d
   ```
   The Compose file runs `mongo:7` on port `27017` with a named volume and a `mongosh` healthcheck.
2. Install and configure the server:
   ```bash
   cd server
   cp .env.example .env
   npm install
   npm run seed        # tsx, reads source snapshots
   npm run dev         # tsx watch src/index.ts
   ```
3. Install and configure the client in another terminal:
   ```bash
   cd client
   cp .env.example .env
   npm install
   npm run dev         # Vite on http://localhost:5173, proxies /api to :5000
   ```
4. Check `GET http://localhost:5000/api/v1/health` and open `http://localhost:5173`.

The Vite dev server proxies `/api` to `http://localhost:5000` (`client/vite.config.ts`), so the default `/api/v1` client base works without CORS changes in local development.

## Production on one process

Build, seed, and start from the repository root:

```bash
npm ci --prefix server
npm ci --prefix client
npm run build
npm run seed          # runs node server/dist/scripts/seed.js; requires build first
NODE_ENV=production npm start
```

`npm start` runs `node server/dist/index.js`. With `NODE_ENV=production`, the process serves the built client from `client/dist` and the API from `/api/v1` on the same origin. Set `MONGODB_URI`, `PORT` (if the platform requires it), and optional `GITHUB_TOKEN` in the host environment.

### Heroku-style deployment

Root `Procfile` uses a single web process, and root `package.json` provides `heroku-postbuild`:

```text
heroku-postbuild: server ci + build + prune, client ci + build, remove client/node_modules
```

A typical flow:

```bash
heroku create your-shiptrace-app
heroku config:set NODE_ENV=production MONGODB_URI="mongodb+srv://..."
heroku config:set GITHUB_TOKEN="github_pat_..."
git push heroku main
heroku run npm run seed
```

Use a MongoDB Atlas cluster or another persistent MongoDB service because dyno filesystems are ephemeral. The seed command is idempotent and safe to rerun.

### Docker

`docker-compose.yml` runs only MongoDB. The application builds and runs on the host or in any Node 22 runtime. The Compose service exposes `27017`, mounts `shiptrace_mongo_data`, and checks availability with `db.adminCommand('ping').ok`.

### AWS Lambda Web Adapter compatibility

When the environment provides `AWS_LAMBDA_HTTP_ENDPOINT` (for example `0.0.0.0:8080`), `server/src/index.ts` binds HTTP immediately to that host and port instead of blocking the container init on MongoDB. Route middleware on `/api/v1` ensures the MongoDB connection before data handlers run and returns errors through the JSON envelope. `GET /api/v1/health` waits at most 2.5 seconds for the driver and otherwise reports the current `database`/`status` values so the probe still responds quickly.

The live deployment runs the client at `https://frigga.opxz.dev` (AWS Amplify, `ap-south-1`) built with `VITE_API_BASE_URL=https://g7ltn9zp79lrvs2b.67f.lambda-web.ap-south-1.on.aws/api/v1`, backed by AWS Lambda Web Functions (`shiptrace-api`, `ap-south-1`) with MongoDB Atlas and `GITHUB_TOKEN`.

## Request path and network controls

- `app.set('trust proxy', 1)` trusts one reverse proxy hop for hosted platforms.
- Helmet sets a CSP with `default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`, and `connect-src 'self'` plus each configured origin in `CLIENT_ORIGIN`.
- CORS allows requests with no `Origin`, same-host origins, `*`, or an allowlisted origin. Other origins fail through the error handler.
- JSON request bodies are limited to `1mb`.
- JavaScript and CSS are bundled locally, and variable fonts are bundled through `@fontsource-variable`, so the client does not require external CDN origins at runtime.

If you put a CDN or separate frontend in front of the API, add that frontend origin to `CLIENT_ORIGIN` and rebuild/set `VITE_API_BASE_URL` accordingly.

## Health, logs, and shutdown

- `GET /api/v1/health` returns `200` with `{ ok, service, status, database, timestamp }`. `status` and `database` reflect the Mongoose connection state; the endpoint stays reachable even when MongoDB is disconnected so a platform probe can report degraded state.
- `GET /api/v1/rate-limit` reports the latest observed GitHub core quota and calls GitHub's `/rate_limit` endpoint.
- Startup logs the API URL and, when static serving is enabled, the client bundle path. Request logging is not included; use the platform's HTTP access logs or add a logger for richer observability.
- `SIGINT` and `SIGTERM` close the HTTP server and disconnect Mongoose before exiting.

## CI/CD

`.github/workflows/ci.yml` defines two jobs on Node 22 for pushes and pull requests to `main`:

- **Server Typecheck, Build & Tests:** `npm ci`, `npm run typecheck`, `npm run build`, `npm test` inside `server/`.
- **Client Typecheck, Test & Build:** `npm ci`, `npm run typecheck`, `npm test`, `npm run build` inside `client/`.

The workflow does not deploy automatically. Deployment is manual through the chosen host, and the public repository is expected to show the latest `ShipTrace CI` run as green.

## Operational limits

- The hosted demo (`https://frigga.opxz.dev` and `https://g7ltn9zp79lrvs2b.67f.lambda-web.ap-south-1.on.aws/api/v1`) runs on AWS Amplify and AWS Lambda Web Functions (`ap-south-1`); no Terraform or CloudFormation files are checked into the repo.
- No Dockerfile, Kubernetes manifests, Terraform, background worker, or cron job is included.
- Sync runs inside the HTTP request that registers or refreshes a repository. Long repositories and low GitHub quotas can make that request slow or partial, so clients should show the returned `syncStatus` and retry later.
- Without `GITHUB_TOKEN`, GitHub allows 60 requests per hour per IP. Base PR sync stops at 2 pages (200 PRs) and releases at 1 page (100 releases); truncated syncs are marked `partial` and keep the previous ETag so the next sync can backfill. Enrichment covers only the latest 15 merged PRs.
- The app has no authentication or per-user data isolation. Do not expose an unauthenticated write-capable instance on the public internet; add an auth layer if multi-tenant deployment is needed.
- The seed bundle contains public GitHub snapshot data and update timestamps; it is safe to ship in the repo, but it is not a live cache.
