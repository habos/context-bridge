---
name: pr-review
description: First-pass review checklist for context-bridge pull requests. Use when reviewing any PR before it goes to Harry.
---
# PR review

Check, in order:
1. Does it do what the linked issue asks, and nothing unrelated?
2. Authorization: every read and write filtered by the authenticated user or share recipient; revoke and expiry honoured.
3. Privacy: no context content in logs, emails, errors or analytics.
4. Tests cover the acceptance criteria, including a negative access test.
5. Portability: no host-specific auth, storage or edge-only APIs; Drizzle only.
6. Migrations are additive and reversible.
Leave findings as PR comments with a suggested fix. Approve only when all six pass, then hand to Harry.
