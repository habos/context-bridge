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

### Authorization server endpoints (issue #4)

Code: `apps/web/lib/oauth` (framework-free, Request to Response) wired by `apps/web/lib/oauth-server.ts`; data access in `packages/db/src/oauth.ts`.

| Endpoint | Notes |
| --- | --- |
| `GET /.well-known/oauth-authorization-server` | RFC 8414. Advertises `client_id_metadata_document_supported` and `authorization_response_iss_parameter_supported`. |
| `POST /oauth/register` | RFC 7591 dynamic registration (deprecated in MCP 2026-07-28 but used by most AI tools today). Every client is public (`token_endpoint_auth_method: none`). |
| `GET /oauth/authorize` | PKCE S256 and `resource` equal to `MCP_RESOURCE_URL` required. Signed out: redirect to `/sign-in?callbackURL=<authorize URL>` (frontend, Figma 1.1). Signed in: redirect to `/oauth/consent` with the same query. |
| `POST /oauth/authorize` | The consent form (Figma 1.4): original params as hidden fields, `decision=allow\|deny`, one `granted_scope` per ticked box. Same-origin only. Creates or updates the user's one live grant for that client, then redirects with `code`, `state` and `iss`. |
| `POST /oauth/token` | `authorization_code` and `refresh_token`. Codes live 5 minutes and work once; a replayed code revokes the grant's tokens. Access tokens 1 hour; refresh tokens 30 days and rotate; reuse of a rotated refresh token revokes the grant's tokens. |
| `POST /oauth/revoke` | RFC 7009. Revoking a refresh token also revokes the grant's access tokens. |

- Client ID Metadata Documents: a `client_id` that is an https URL is fetched on every authorize request (https, port 443, public IPs only checked at connect time, no redirects, 5 s, 5 KB) and its `client_id` must equal the URL. The consent screen shows its host.
- Redirect URIs: https, http on loopback, or a native app scheme; exact match, except the port of a loopback IP literal (OAuth 2.1 section 8.4.2).
- Scopes live on the grant, so changing them in the dashboard applies to live tokens at once.

## MCP transport

Streamable HTTP via the SDK's web-standard transport, stateless (a new server per request, JSON responses). It runs unchanged on Node, serverless functions and containers.

## Data

- `context_entries` holds markdown plus metadata, a generated `tsvector` (title weight A, body weight B, GIN index) and a `vector(1024)` embedding with its model name (HNSW, cosine).
- `shares` has a public 8-character Crockford base32 `share_id`, `expires_at` (database check: after creation and at most 1 year later) and `revoked_at`. `share_recipients` holds lower-cased emails, an optional `user_id` and `first_fetched_at`.
- `audit_events` records actions with id-only metadata.
- Expiry rules live in `packages/shared/src/expiry.ts` and are enforced server-side as well as in the database.
- The embedding provider sits behind an interface (to be added with search). Changing dimensions needs an ADR, a migration and a backfill.

## Sharing (issue #7)

- `share_context` (apps/mcp/src/tools/share-context.ts) requires the `share` scope and `confirmed: true`. It resolves the expiry server-side, lower-cases and de-duplicates recipients, and writes the entry, share, recipients and a `share.created` audit event in one transaction (`packages/db/src/shares.ts`). Recipients with an account are linked by user id.
- Email goes through the `Mailer` interface in `packages/mail`. The default is SMTP via `SMTP_URL`, so any provider works; without it, notices are skipped with a warning (development only). The notice (`share-notice.ts`) holds the sender, title, share ID, `APP_URL/received/<shareId>`, a sample prompt and, for addresses with no account, a sign-up invite. It never holds content. Each recipient gets their own email, sent after the share commits. A failed send leaves the share in place, `notified_at` stays null, and the tool tells the sender who to tell.
- Rate limits use the `RateLimiter` interface, with a Postgres fixed-window default (`rate_limits` table): 30 shares an hour and 200 recipients a day per sender.
- Reads (issue #8): every read goes through `packages/db/src/share-access.ts`. A share is readable by its sender or a recipient, matched by user id or, before linking, by verified sign-in email, and only while it is neither revoked nor expired. That holds for the sender too. Every refusal gets the same `SHARE_UNAVAILABLE` text. A recipient's first fetch sets `first_fetched_at`, links the row to the account and writes one `share.fetched` audit event. `list_shares` returns metadata only: it filters and sorts with `packages/shared` status rules over the newest 2,000 shares and pages with an offset cursor. Only the sender can `revoke_share`, it is idempotent, and it takes effect immediately.
- Search (issue #9): `find_shared_context` runs `packages/db/src/search.ts`. It fuses Postgres full-text (`websearch_to_tsquery`, `ts_rank_cd`) and pgvector cosine distance with reciprocal rank fusion (k = 60, 50 candidates per leg), and any readable share ID in the query ranks first. Both legs only see live shares the viewer sent or received. Vectors are compared only with vectors from the same model. Embeddings are computed when a share is saved, behind `EmbeddingProvider` (`apps/mcp/src/embeddings`, chosen by `EMBEDDING_PROVIDER`). With no provider, or when a call fails, search uses full-text alone. Search is limited to 300 calls an hour per user. Queries are never logged.
- Confirmation (issue #35): `share_context` without `confirmed: true` only drafts. It validates the expiry and returns the draft plus a `draftId`, and nothing is stored or sent. The `draftId` is `<expiry>-<nonce>-<HMAC-SHA256>` under `DRAFT_SECRET`, computed over the user id and the canonical draft (title, type, tags, source tool, markdown, sorted recipients, requested expiry), and it is valid for 24 hours. A confirmed call must carry a valid `draftId` for exactly its own arguments, so a send always follows a review of the same content. The tool carries `_meta.ui.resourceUri = ui://context-bridge/share-review`, an MCP Apps view (`apps/mcp/src/ui/share-review.ts`, Figma 2.1, 2.2 and 2.2a). Hosts with MCP Apps render it from `structuredContent`. Send calls `share_context` through the host with `confirmed: true` and the `draftId`; Edit posts a chat message so the AI redrafts; Cancel sends nothing and tells the model. Other clients get the text review (Figma 2.1a). Each `draftId` can be sent once, guarded by a single-use rate-limit key. Form-mode elicitation is not used yet, because the stateless JSON transport cannot send server-to-client requests. It becomes possible with the 2026-07-28 multi round-trip requests once the SDK supports them.
- Tool handler errors are logged by error name only and answered with a generic message, because arguments carry content.

## Privacy guard rails in code

- `log` in `packages/shared` takes metadata only and redacts content-like keys; ESLint forbids `console`.
- Tool errors say what the AI can relay (not allowed, not found, revoked, expired) without revealing other users' shares.

## Design tokens

`apps/web/app/globals.css` defines Tailwind v4 theme variables one to one with the Figma Foundations variables (`bg/canvas` -> `--color-bg-canvas`, `radius/md` -> `--radius-md`, `size/body` -> `--text-body`). Figma `space/N` equals Tailwind's 4 px spacing scale. Text styles are `type-*` utilities. Breakpoints: base = 360 frames, `md:` = 768 frames, `xl:` (1280 and up) = 1440 frames. ui-ux sets each Figma variable's Web code syntax to the matching CSS variable; tokens change in Figma first, then in code.

## Deploy

- One `Dockerfile` with targets `web`, `mcp` and `migrate`. CI builds both images and smoke-tests the MCP image.
- Vercel hosts `apps/web` as a Next.js project and `apps/mcp` as a Node function project; Neon provides Postgres. Nothing in the code depends on either.
- Migrations run as an explicit step (`pnpm db:migrate` or the `migrate` image) before a production deploy.
