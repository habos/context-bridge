---
name: auth-flow
description: Google sign-in for the web app and OAuth 2.1 for MCP clients. Use when touching login, sessions, tokens or client registration.
---
# Auth flow

- Web: our own Google OAuth via Auth.js or Better Auth with the Drizzle adapter; sessions in Postgres. No host-specific auth.
- MCP: the app is an OAuth 2.1 authorization server per the MCP authorization spec. Publish protected-resource and authorization-server metadata, support dynamic client registration and PKCE, and sign the user in with Google during the authorize step.
- Scopes: `share` (share_context), `read` (find_shared_context, get_context, list_shares), `revoke` (revoke_share). The consent screen lets the user grant any subset; each tool checks its scope on every call.
- Access tokens are short-lived and scoped to the MCP resource; refresh tokens rotate. Store only hashes of tokens.
- The dashboard lists connected clients and lets the user revoke each one.
- Check redirect URIs exactly; never accept wildcard redirects.
- Any change here needs security-devops review.
