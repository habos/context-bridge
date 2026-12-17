# ADR 0001: Stack and portability

Status: accepted (2026-12-17)

Decision: TypeScript monorepo with Next.js, a remote MCP server on Streamable HTTP, and Postgres with Drizzle, full-text search and pgvector. Hosted on Vercel plus Neon at first.

To keep migration cheap we use our own Google OAuth, only standard Postgres through Drizzle, no host-specific storage or auth, and a Dockerfile that CI builds on every PR. Moving to Cloud Run, Fly or any container host should need only new environment variables and a Postgres connection string.
