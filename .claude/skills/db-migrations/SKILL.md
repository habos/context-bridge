---
name: db-migrations
description: Drizzle schema and migration rules for context-bridge. Use when changing packages/db.
---
# DB migrations

- Schema lives in `packages/db/schema.ts`; generate migrations with `drizzle-kit generate`, commit the SQL, apply with `pnpm db:migrate`.
- Core tables: `users`, `accounts`/`sessions` (auth), `oauth_clients`, `oauth_tokens`, `context_entries` (markdown body, type, title, tags, source_tool, author_id, timestamps, tsvector, embedding vector), `shares` (entry_id, sender_id, share_id, expires_at, revoked_at), `share_recipients` (share_id, email, user_id nullable), `audit_events`.
- Migrations are additive; destructive changes go in a separate PR with a backfill plan.
- Use only standard Postgres plus the `vector` extension; nothing provider-specific.
- Encryption at rest is provided by the host; encrypt especially sensitive columns at the application layer if an ADR says so.
