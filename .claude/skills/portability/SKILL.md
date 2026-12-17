---
name: portability
description: Keep context-bridge free of hosting lock-in so it can move off Vercel and Neon cheaply. Use when adding any dependency, config or infrastructure.
---
# Portability

- Our own Google OAuth; no Vercel, Supabase or Neon auth products.
- Postgres only through Drizzle and standard SQL plus pgvector.
- No Vercel KV, Blob, Edge Config or edge-only runtime APIs. If a cache or queue is needed, put it behind an interface with a Postgres-backed default.
- All config from environment variables listed in `.env.example`.
- The root `Dockerfile` must build and run the web app and MCP server; CI builds it on every PR.
- Before adding a dependency, check it runs on plain Node.js.
