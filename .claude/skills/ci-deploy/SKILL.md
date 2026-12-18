---
name: ci-deploy
description: CI pipeline and deployment rules for context-bridge. Use when editing GitHub Actions, the Dockerfile or deploy config.
---
# CI and deploy

- GitHub Actions on every PR: install, lint, typecheck, unit and integration tests (Postgres service with pgvector), Docker build.
- Preview deploys per PR on Vercel; production deploys only from `main`, and only with Harry's explicit go-ahead (merging to `main` must not deploy to production on its own).
- Database migrations run as a separate, explicit step before a production deploy.
- Production deploys and production data changes need Harry's explicit go-ahead.
