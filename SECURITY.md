# Security

## Reporting a vulnerability

Please use GitHub's **Report a vulnerability** (Security tab > Advisories) to report privately. Do not open
a public issue for anything that could expose users' shared context, tokens or accounts.

## What CI checks on every PR

| Check | Where | Fails the PR on |
| --- | --- | --- |
| CodeQL (`security-extended`, JavaScript/TypeScript and Actions) | `.github/workflows/codeql.yml` | new security alerts (once code scanning is required in branch rules) |
| Dependency review | `ci.yml` job `dependency-review` | new dependencies with high or critical advisories, or GPL/AGPL/SSPL licences |
| `pnpm audit --prod --audit-level high` | `ci.yml` job `check` | known high or critical advisories in production dependencies |
| gitleaks (full history) | `ci.yml` job `secrets` | committed secrets |
| Dependabot | `.github/dependabot.yml` | opens weekly update PRs for npm, Actions, Docker and Compose images |

All workflow actions are pinned to commit SHAs and container images to digests; Dependabot keeps them
current. Workflows default to `contents: read` and do not persist the checkout token.

## Repository settings to turn on (Harry)

**Settings > Code security** (free for public repositories):

- Dependency graph, Dependabot alerts and Dependabot security updates: on.
- Secret scanning: on. **Push protection**: on, so pushes containing recognised secrets are blocked
  before they land. Do not bypass a block for a real secret; rotate it instead.
- Code scanning: the CodeQL workflow in this repo is the setup; leave "default setup" off so they don't
  run twice.
- Private vulnerability reporting: on.

**Settings > Actions > General**:

- Workflow permissions: **Read repository contents** (the default for new repos), and leave "Allow GitHub
  Actions to create and approve pull requests" off.
- Fork pull request workflows: require approval for first-time contributors.

## If a secret leaks

1. Revoke or rotate it at the provider first (Google Cloud, Vercel, Neon, `BETTER_AUTH_SECRET`). Rotating
   `BETTER_AUTH_SECRET` signs everyone out; that is expected.
2. Then remove it from the code. Removing it from history does not make it safe again.
3. Check provider logs for use of the leaked value.

## Handling rules (from CLAUDE.md)

- Context content never goes into emails, logs, analytics or error reports.
- Every query is scoped to the authenticated user; a share is readable only by its sender and recipients,
  never after revoke or expiry.
