# @context-bridge/testing

Test-only helpers. App code never imports this package.

## Integration tests (Vitest, `*.int.test.ts`)

`pnpm test:integration` needs `DATABASE_URL` (`docker compose up -d db`). The global setup migrates a
template database from scratch once per run; each file gets its own copy, so files never share rows.

```ts
import { createGrant, createShare, createTestDatabase, createUser } from '@context-bridge/testing';

let t: TestDatabase;
beforeAll(async () => (t = await createTestDatabase()));
afterAll(() => t.drop());

const alice = await createUser(t.db);
const bob = await createUser(t.db);
const { share } = await createShare(t.db, alice, { recipients: [bob, 'new.person@example.test'] });
const { accessToken } = await createGrant(t.db, bob, { scopes: ['read'] });
```

Also: `createEntry`, `expiredShare`, `revokedShare`, `createSession` (a signed-in web session).

## Negative access suite

Every feature that reads a share runs the suite against its own reader. It checks the positive
controls, another user, revoked, expired, unknown and malformed share IDs, cross-share leaks, and
that every denial looks the same.

```ts
import { describeShareAccess } from '@context-bridge/testing/vitest';

describeShareAccess('get_context', {
  read: ({ db, user, shareId }) => getContext(db, user.id, { shareId }),
  // For MCP tool results: isDenied: (o) => !o.ok || (o.value as CallToolResult).isError === true,
});
```

New ways to read go into `SHARE_ACCESS_CASES` in `src/access.ts`. Never skip a case.

## End to end (Playwright, `apps/web/e2e`)

`pnpm test:e2e` migrates a separate `<db>_e2e` database and starts the web app on port 3100 with
fake Google credentials. Import `test` from `e2e/fixtures.ts`: every request to Google gets a stub
page, and `signIn()` gives the browser a real Better Auth session for a new user, as if they had
just come back from Google. Tests run at 360 (mobile) and 1440 (desktop).
