---
name: testing-strategy
description: What to test and how in context-bridge. Use when writing or reviewing tests.
---
# Testing strategy

- Unit: Vitest for logic in `packages/*` and `apps/*`.
- Integration: Vitest against a real Postgres with pgvector (Docker or Testcontainers); migrate fresh per run.
- End to end: Playwright for sign-in (mocked Google), share, receive, revoke, export and delete.
- Always include negative access tests: another user, a revoked share, an expired share, a wrong share ID.
- Never disable or skip a test to make CI pass.
