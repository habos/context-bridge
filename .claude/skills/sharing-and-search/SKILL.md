---
name: sharing-and-search
description: Rules for creating shares, notifying recipients, and natural-language retrieval with full-text plus pgvector. Use when working on share or search logic.
---
# Sharing and search

Sharing
- A share packages one context entry for one or more recipient emails, with an expiry: 30 days by default, at most 1 year (enforced server-side).
- Recipients who have no account yet get access once they sign in with that Google email.
- Email notification contains sender name, title, share ID, an Open in context-bridge link, and a sample prompt to paste into the recipient's AI. Never the content.
- Recipients get content through `find_shared_context` / `get_context`, or by downloading a .md file from the dashboard (authenticated, recipient-only, blocked after revoke or expiry). No download link or content in emails; no inline content preview in the dashboard. There is no hide; lists are sorted and filtered by status instead.
- Record the first fetch per recipient (time only); an MCP fetch or a dashboard download both count and show it in the sender's share detail. Never notify the sender about fetches.
- Revoke and expiry take effect immediately for every read path, including search results.

Search
- Hybrid retrieval: Postgres full-text (`tsvector`, `websearch_to_tsquery`) plus pgvector cosine similarity, merged with reciprocal rank fusion.
- Search only over entries the caller sent or received through a live share.
- Embeddings are computed on save behind a small provider interface so the model can be swapped; record the model name with each vector.
- Share ID lookup is the exact fallback when natural-language search misses.
