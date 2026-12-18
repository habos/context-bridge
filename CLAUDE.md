# CLAUDE.md

Every agent reads this file first. Product requirements are in `docs/requirements.md`; architecture decisions are in `docs/adr/`.

## Product in one paragraph
context-bridge lets a user deliberately share a package of context with another person's AI. Saving and sharing happen only when the user asks. The recipient is notified by email (never with the content) and fetches the context through the MCP server, by natural-language request or by share ID.

## Stack
- TypeScript everywhere, pnpm workspaces.
- `apps/web`: Next.js (App Router) dashboard and Google sign-in.
- `apps/mcp`: remote MCP server, Streamable HTTP, official `@modelcontextprotocol/sdk`, OAuth 2.1 authorization server backed by Google sign-in.
- `packages/db`: Drizzle ORM schema and migrations, Postgres full-text search plus pgvector.
- `packages/shared`: types and zod schemas shared by web and mcp.

## Portability rules (no lock-in)
- Auth is our own Google OAuth (Auth.js or Better Auth with the Drizzle adapter). Do not use Vercel-, Supabase- or Neon-specific auth, KV, blob or edge-only APIs.
- Talk to Postgres only through Drizzle and standard SQL. Any Postgres 15+ with pgvector must work.
- Keep the `Dockerfile` building and running; CI builds it on every PR.
- Configuration comes from environment variables documented in `.env.example`. Never commit secrets.

## Team and workflow
- Agents are defined in `.claude/agents/`: tech-lead, backend-mcp, frontend, ui-ux, qa, security-devops. Only ui-ux edits Figma.
- Agent definitions live in `.claude/agents/`. Each issue is worked by one parallel Claude Code session in the role named on the issue.
- One issue, one branch (`<role>/<issue-number>-<slug>`), one PR that links the issue.
- Agents merge their own PRs once they are green (Harry, 18 Dec 2026), then keep working. Green is defined in `.claude/skills/pr-workflow/SKILL.md`. Agents never force-push to `main`, change branch protection, or deploy to production without Harry's go-ahead.
- Follow `.claude/skills/pr-workflow/SKILL.md` for commits, PRs and the definition of done.

## Commands
- `pnpm install`; copy `.env.example` to `.env` and fill it in.
- `docker compose up -d db` starts Postgres 17 with pgvector; `pnpm db:migrate` applies migrations.
- `pnpm dev` runs web (3000) and mcp (3001).
- `pnpm lint`, `pnpm typecheck`, `pnpm test` (unit), `pnpm test:integration` and `pnpm test:e2e` (both need `DATABASE_URL`). Test helpers: `packages/testing/README.md`.
- `pnpm db:generate` after changing `packages/db/schema.ts`; commit the SQL.
- `docker build --target web .` and `docker build --target mcp .` build the images.
- Architecture: `docs/adr/0002-architecture.md`.

## Hard rules
- Context content never goes into emails, logs, analytics or error reports.
- Every query is scoped to the authenticated user; a share is readable only by its recipients and sender, and never after revoke or expiry.
- Ask Harry in chat, not in files, when a requirement is unclear.
