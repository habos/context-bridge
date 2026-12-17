---
name: pr-workflow
description: Branch, commit and pull request conventions and the definition of done. Use before opening or updating any PR in context-bridge.
---
# PR workflow

1. Branch from `main`: `<role>/<issue-number>-<short-slug>`, e.g. `backend-mcp/12-share-context-tool`.
2. Commits: Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`), small and focused.
3. Open the PR with `.github/pull_request_template.md`, link the issue with `Closes #N`, name the role.
4. Definition of done:
   - Acceptance criteria in the issue are met.
   - `pnpm lint`, `pnpm typecheck`, `pnpm test` pass and the Docker image builds.
   - No context content in logs, emails or errors; queries scoped to the user.
   - Docs, `.env.example` or an ADR updated when behaviour or config changed.
5. Request review from the tech lead; auth or data changes also from security-devops.
6. Harry approves and merges. Never merge yourself, never force-push `main`, never skip a failing test.
