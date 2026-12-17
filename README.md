# context-bridge

Share established AI context with other people, across AI tools.

A user packages context (a meeting recap, project decisions, a spec) and their AI sends it to a recipient through the context-bridge MCP server. The recipient gets an email notice (never the content), then asks their own AI in plain language to fetch it, with a share ID as a fallback.

- Google sign-in
- Remote MCP server (Streamable HTTP, OAuth 2.1) for Claude, ChatGPT, Gemini and other major AI tools
- Postgres with full-text search and pgvector
- Next.js dashboard for sent and received context, revoke, expiry, export and delete

See `docs/requirements.md` for the product requirements and `CLAUDE.md` for how the Claude agent team works in this repo.

## Status

Planning and setup. No application code yet.
