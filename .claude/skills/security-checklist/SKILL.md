---
name: security-checklist
description: Security and privacy review for changes to auth, tokens, sharing, storage or email. Use when reviewing such a PR or before a release.
---
# Security checklist

- Authorization on every query; no IDOR through share IDs or entry IDs.
- Tokens: short-lived, hashed at rest, rotating refresh, exact redirect URI match, PKCE required.
- Revoke and expiry enforced on every read path, including search and embeddings.
- No context content in logs, emails, analytics or error trackers.
- Rate limits on share creation, search and email sends.
- Export returns all of a user's data; delete removes entries, shares, embeddings and tokens.
- Dependencies scanned in CI; no secrets in the repo.
