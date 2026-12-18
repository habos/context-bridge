# ADR 0002: Architecture of the scaffold

Status: accepted (2026-12-18, tech lead)

Builds on ADR 0001. This records how the pieces fit so each role can work in parallel.

## Layout

| Path | What | Runs as |
| --- | --- | --- |
| `apps/web` | Next.js 16 App Router dashboard, Google sign-in, and the OAuth 2.1 authorization server for MCP clients | `next build` standalone output |
| `apps/mcp` | Remote MCP server (resource server only) | Hono app on `@hono/node-server`, bundled with tsup |
| `packages/db` | Drizzle schema (`schema.ts`), SQL migrations, db client, access-token verification | library |
| `packages/shared` | zod tool schemas, scopes, expiry and status rules, share IDs, metadata-only logger | library |

Workspace packages export TypeScript source (no build step). Next.js transpiles them; tsup bundles them into the MCP server.

## Auth

- Web sign-in: Better Auth with the Drizzle adapter, Google as the only provider, sessions in Postgres. Its core tables are `users`, `sessions`, `accounts`, `verifications` in `schema.ts`.
- MCP clients: `apps/web` is the authorization server and issuer (`APP_URL`), because it owns Google sign-in and the consent screen (Figma 1.4). It will publish RFC 8414 metadata, support dynamic client registration (RFC 7591), PKCE S256 only, resource indicators (RFC 8707) bound to `MCP_RESOURCE_URL`, rotating refresh tokens and revocation.
- We implement the authorization server on our own `oauth_clients`, `oauth_grants`, `oauth_codes`, `oauth_tokens` tables rather than a plugin, so that a grant (one connected AI tool for one user, with the scopes the user ticked) maps directly to Connected AI tools (Figma 4.3). Tokens are opaque random strings; only SHA-256 hashes are stored.
- `apps/mcp` is a resource server. It serves RFC 9728 protected resource metadata, answers 401 with `WWW-Authenticate: Bearer resource_metadata=...`, and resolves every bearer token through `verifyAccessToken` in `packages/db`. User identity comes only from the token.
- Scopes `share`, `read`, `revoke` (`packages/shared/src/scopes.ts`) are checked on every tool call.

## MCP transport

Streamable HTTP via the SDK's web-standard transport, stateless (a new server per request, JSON responses). It runs unchanged on Node, serverless functions and containers.

## Data

- `context_entries` holds markdown plus metadata, a generated `tsvector` (title weight A, body weight B, GIN index) and a `vector(1024)` embedding with its model name (HNSW, cosine).
- `shares` has a public 8-character Crockford base32 `share_id`, `expires_at` (database check: after creation and at most 1 year later) and `revoked_at`. `share_recipients` holds lower-cased emails, an optional `user_id` and `first_fetched_at`.
- `audit_events` records actions with id-only metadata.
- Expiry rules live in `packages/shared/src/expiry.ts` and are enforced server-side as well as in the database.
- The embedding provider sits behind an interface (to be added with search). Changing dimensions needs an ADR, a migration and a backfill.

## Privacy guard rails in code

- `log` in `packages/shared` takes metadata only and redacts content-like keys; ESLint forbids `console`.
- Tool errors say what the AI can relay (not allowed, not found, revoked, expired) without revealing other users' shares.

## Design tokens

`apps/web/app/globals.css` defines Tailwind v4 theme variables one to one with the Figma Foundations variables (`bg/canvas` -> `--color-bg-canvas`, `radius/md` -> `--radius-md`, `size/body` -> `--text-body`). Figma `space/N` equals Tailwind's 4 px spacing scale. Text styles are `type-*` utilities. Breakpoints: base = 360 frames, `md:` = 768 frames, `xl:` (1280 and up) = 1440 frames. ui-ux sets each Figma variable's Web code syntax to the matching CSS variable; tokens change in Figma first, then in code.

## Deploy

- One `Dockerfile` with targets `web`, `mcp` and `migrate`. CI builds both images and smoke-tests the MCP image.
- Vercel hosts `apps/web` as a Next.js project and `apps/mcp` as a Node function project; Neon provides Postgres. Nothing in the code depends on either.
- Migrations run as an explicit step (`pnpm db:migrate` or the `migrate` image) before a production deploy.
