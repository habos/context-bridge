---
name: issue-breakdown
description: Turn a requirement into small, independently shippable GitHub issues, each owned by one agent role. Use when planning new work.
---
# Issue breakdown

- One issue = one PR = roughly a day of agent work or less.
- Use `.github/ISSUE_TEMPLATE/task.md`. Fill Role, Goal, Acceptance criteria (testable), Out of scope, Depends on.
- Order by dependency: schema, then auth, then MCP tools, then UI, then hardening.
- Issues that can run in parallel must not edit the same files; split by package where possible.
- Label each issue with its role (`role:backend-mcp`, `role:frontend`, `role:qa`, `role:security-devops`, `role:tech-lead`).
