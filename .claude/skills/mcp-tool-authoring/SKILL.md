---
name: mcp-tool-authoring
description: How to add or change a tool on the context-bridge MCP server. Use when working in apps/mcp.
---
# MCP tool authoring

- Server: official TypeScript SDK `@modelcontextprotocol/sdk`, Streamable HTTP transport, stateless request handling so it runs on serverless and containers.
- Define each tool with a zod input schema in `packages/shared`, a clear one-sentence description written for an AI reader, and annotations (`readOnlyHint`, `destructiveHint`) set correctly.
- Resolve the user from the OAuth access token on every call; never trust a user id passed in arguments.
- Core tools: `share_context`, `find_shared_context`, `get_context`, `list_shares`, `revoke_share`.
- `share_context` only runs when the user asked to share. Its description must say so, so the model does not call it on its own, and must tell the model to show the user the drafted markdown, recipients and expiry and get an explicit yes before calling it. Offer a rich confirmation card with Send and Edit buttons in clients that support interactive MCP UI, and a plain-text confirmation everywhere else.
- `find_shared_context` takes a natural-language query and returns the best matches with share IDs, titles, sender and date; `get_context` returns full markdown for one share ID.
- Return markdown content plus structured metadata; keep responses within a few thousand tokens and paginate lists.
- Errors: return a clear message the AI can relay (not found, revoked, expired, not shared with you) without leaking whether other users' shares exist.
- Test every tool with the MCP Inspector and a unit test (see `mcp-client-testing`).
