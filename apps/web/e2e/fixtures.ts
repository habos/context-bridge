import { test as base, expect, type Page } from '@playwright/test';
import { createDb, type Database } from '@context-bridge/db';
import { createSession, createUser } from '@context-bridge/testing';
import { E2E_ENV } from './env';

type User = Awaited<ReturnType<typeof createUser>>;

interface Fixtures {
  /** Sign the page in as a new (or given) user, as if they had just come back from Google. */
  signIn: (user?: User) => Promise<User>;
}

interface WorkerFixtures {
  db: Database;
}

/**
 * `test` with mocked Google sign-in. Any request to Google is answered by a stub, so a test that
 * clicks "Continue with Google" by mistake fails loudly instead of reaching the real service.
 */
export const test = base.extend<Fixtures, WorkerFixtures>({
  db: [
    // Playwright requires an object pattern here, even when the fixture needs nothing.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const { db, pool } = createDb(E2E_ENV.DATABASE_URL, { max: 2 });
      await use(db);
      await pool.end();
    },
    { scope: 'worker' },
  ],
  page: async ({ page }, use) => {
    await stubGoogle(page);
    await use(page);
  },
  signIn: async ({ db, context }, use) => {
    await use(async (existing) => {
      const user = existing ?? (await createUser(db));
      const session = await createSession(db, user, E2E_ENV.BETTER_AUTH_SECRET);
      await context.addCookies([
        {
          name: session.cookieName,
          value: session.cookieValue,
          url: E2E_ENV.APP_URL,
          httpOnly: true,
          sameSite: 'Lax',
          expires: Math.floor(session.expiresAt.getTime() / 1000),
        },
      ]);
      return user;
    });
  },
});

export const GOOGLE_STUB_TITLE = 'Google sign-in (stubbed in tests)';

async function stubGoogle(page: Page) {
  await page.route(/^https:\/\/([a-z0-9-]+\.)*google(apis)?\.com\//, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><title>${GOOGLE_STUB_TITLE}</title><h1>${GOOGLE_STUB_TITLE}</h1>`,
    }),
  );
}

export { expect };
