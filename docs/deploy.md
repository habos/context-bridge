# Deploying context-bridge

Two deployables, one database:

| App | Vercel project | Root directory | Other hosts |
| --- | --- | --- | --- |
| `apps/web` (dashboard, Google sign-in, OAuth authorization server) | `context-bridge-web` | `apps/web` | Docker image `--target web` |
| `apps/mcp` (remote MCP server) | `context-bridge-mcp` | `apps/mcp` | Docker image `--target mcp` |
| Postgres 15+ with pgvector | Neon | | any Postgres with pgvector |

Nothing in the code depends on Vercel or Neon. The only Vercel files are `apps/*/vercel.json`, which hold
settings (framework, rewrites, which branches deploy). The MCP serverless entry, `apps/mcp/api/index.ts`,
is a plain web-standard `fetch` handler. Moving host means building the Docker images and setting the same
environment variables; see the end of this page.

## Rules

- Preview deploys happen for every PR branch, automatically, through Vercel's Git integration.
- Production deploys never happen automatically. `vercel.json` turns off Git deploys for `main`, and the
  only path to production is the **Deploy production** workflow, which Harry starts and approves.
- Database migrations run as their own step before the apps deploy (first job of that workflow).
- Secrets live in Vercel environment variables and GitHub environment secrets, never in the repo.
  `.env.example` lists names only.

## One-time setup (Harry)

### 1. Vercel projects (previews)

1. In Vercel, **Add New > Project**, import `habos/context-bridge`. Set **Root Directory** to `apps/web`.
   Framework preset Next.js. Leave install and build commands at their defaults (Vercel installs from the
   pnpm workspace root).
2. Repeat for a second project with **Root Directory** `apps/mcp`, framework preset **Other**.
3. Vercel's very first deployment of a new project goes to production. Before importing, set the
   environment variables below, or delete that first deployment afterwards.
4. In each project, **Settings > Git**: keep the production branch as `main`. Our `vercel.json` stops `main`
   from deploying by push, so previews still build for PR branches only.
5. In each project, **Settings > Deployment Protection**: keep Vercel Authentication on for previews, so
   preview URLs are not public.

Environment variables (set for Preview and Production separately, values differ):

| Variable | web | mcp | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | yes | Neon pooled connection string |
| `APP_URL` | yes | | public URL of the web app; also the OAuth issuer |
| `BETTER_AUTH_SECRET` | yes | | `openssl rand -base64 32`; different per environment |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | yes | | separate Google OAuth clients for preview and production |
| `CLIENT_IP_HEADER` | yes | | header the host's proxy sets to the caller's IP, for per-IP limits on `/oauth/*`; Vercel `x-forwarded-for` (default), Fly `fly-client-ip`, Cloudflare `cf-connecting-ip`. The proxy must overwrite it |
| `MCP_RESOURCE_URL` | | yes | public URL of the MCP endpoint, ending in `/mcp` |
| `AUTH_ISSUER_URL` | | yes | must equal the web app's `APP_URL` |
| `SMTP_URL` | | yes | SMTP connection URL with credentials (any provider); required in production, the server refuses to start without it |
| `MAIL_FROM` | | yes | sender of recipient notices, e.g. `context-bridge <no-reply@<domain>>`; set SPF, DKIM and DMARC for that domain |
| `DRAFT_SECRET` | | yes | 32+ random bytes (`openssl rand -base64 32`); signs share drafts so a send matches what the user reviewed. Required in production. Rotating it only voids unsent drafts |
| `EMBEDDING_PROVIDER` | | yes | `voyage` in production (Harry, 2026-12-19); `none` turns semantic search off, and full-text search keeps working |
| `VOYAGE_API_KEY` | | yes | Voyage AI key, only when `EMBEDDING_PROVIDER=voyage` |

Preview URLs change per deploy, which Google OAuth redirect URIs and the OAuth resource URL cannot follow.
Give each project a stable preview domain (**Settings > Domains**, assign e.g. `preview.<domain>` and
`mcp-preview.<domain>` to the Preview environment), and register only those redirect URIs on the preview
Google OAuth client. Do not use wildcard redirect URIs.

### Embedding provider data settings (before the first production deploy)

With `EMBEDDING_PROVIDER=voyage`, the title and body of every shared entry, and every search
query, go to Voyage AI. In the Voyage AI account that owns `VOYAGE_API_KEY`, opt out of the use of
API data for model training. Voyage is now part of MongoDB, so this may be under **Organization
Settings** in Atlas. Confirm the retention terms with Voyage (zero data retention where offered),
and use a separate key for preview, with test data only.

### 2. Neon database branch per preview (optional)

The Neon Vercel integration can create a database branch for each preview deployment and set
`DATABASE_URL` for it. If it is enabled, previews need migrations: run them against the branch by hand
(`DATABASE_URL=<branch url> pnpm db:migrate`) or add a migrate step to the preview build later. Without the
integration, all previews share one preview database. Production always uses its own Neon branch, which
the integration must not touch.

### 3. GitHub `production` environment (production gate)

1. Repository **Settings > Environments > New environment**, name it `production`.
2. **Required reviewers**: add Harry. Turn on **Prevent self-review** only if someone else will run deploys.
3. **Deployment branches and tags**: Selected branches, add `main` only.
4. Environment secrets:
   - `DATABASE_URL`: production database (direct, non-pooled connection, for migrations)
   - `VERCEL_TOKEN`: a Vercel access token scoped to the team that owns the two projects
   - `VERCEL_ORG_ID`: team id (from `.vercel/project.json` after `vercel link`, or team settings)
   - `VERCEL_PROJECT_ID_WEB`, `VERCEL_PROJECT_ID_MCP`: the two project ids

To deploy: **Actions > Deploy production > Run workflow** on `main`, type `deploy`, then approve the
pending deployment. The workflow migrates the database, then deploys the MCP server, then the web app.
Rollback: Vercel **Instant Rollback** on each project. Migrations are forward-only, so a rollback that
needs an older schema needs a new migration.

### 4. GitHub security settings

See `SECURITY.md`.

## Not verified yet

The MCP project's Vercel function (`apps/mcp/api/index.ts`, rewritten from every path by
`apps/mcp/vercel.json`) imports workspace packages that ship TypeScript source. Vercel's Node builder is
expected to bundle them, but this has not been tried on a real preview. Check the first preview: `GET
/healthz` returns `{"ok":true}` and `POST /mcp` without a token returns 401 with a `WWW-Authenticate`
header. If the function does not build, host the MCP server from the Docker image instead (below); the web
app is unaffected.

## Leaving Vercel or Neon

1. `docker build --target web` and `docker build --target mcp`; run them on any container host
   (Fly.io, Render, Cloud Run, ECS, a VM). Both listen on `PORT` and need the variables above.
2. Run migrations with `docker build --target migrate -t context-bridge-migrate . && docker run --rm -e
   DATABASE_URL=... context-bridge-migrate`.
3. Point `DATABASE_URL` at any Postgres 15+ with the `vector` extension available. Move data with
   `pg_dump`/`pg_restore`.
4. Replace the deploy steps in `.github/workflows/deploy-production.yml`; keep the `production` environment
   gate and the migrate-first order.
