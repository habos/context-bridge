import type { Page } from '@playwright/test';
import { expect, GOOGLE_STUB_TITLE, test } from './fixtures';
import { createSession, createUser } from '@context-bridge/testing';
import { E2E_ENV } from './env';

/** Sign-in screens (Figma 1.1, 1.1a, 1.1b; issue #5) and the session behind them. */

test('a signed-out visitor is sent to the sign-in screen without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to context-bridge');
  expect(errors).toEqual([]);
});

/**
 * Better Auth rate-limits sign-in per IP in production builds, so the button tests answer the
 * sign-in call themselves; the API-level test further down makes the one real call.
 */
async function captureSocialSignIn(page: Page) {
  const bodies: Record<string, string>[] = [];
  await page.route('**/api/auth/sign-in/social', async (route) => {
    bodies.push(route.request().postDataJSON() as Record<string, string>);
    await route.fulfill({
      json: { url: 'https://accounts.google.com/o/oauth2/v2/auth?stub=1', redirect: true },
    });
  });
  return bodies;
}

test('Continue with Google goes to Google and asks to come back to the requested page', async ({
  page,
}) => {
  const bodies = await captureSocialSignIn(page);
  await page.goto('/sign-in?callbackURL=%2Ftools');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveTitle(GOOGLE_STUB_TITLE);
  expect(bodies[0]).toMatchObject({
    provider: 'google',
    callbackURL: '/tools',
    errorCallbackURL: '/sign-in?error=google&callbackURL=%2Ftools',
  });
});

test('a failed Google sign-in shows the error banner (1.1a)', async ({ page }) => {
  await page.goto('/sign-in?error=access_denied');
  await expect(page.getByRole('alert').filter({ hasText: "Sign-in didn't finish" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
});

test('an email notice link shows the share ID only (1.1b)', async ({ page }) => {
  await page.goto('/received/K7M2X9QA');
  await expect(page).toHaveURL(/\/sign-in\?callbackURL=%2Freceived%2FK7M2X9QA$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to open your share');
  await expect(page.getByText('k7m2x9qa', { exact: true })).toBeVisible();
});

test('a callbackURL to another site is ignored', async ({ page }) => {
  const bodies = await captureSocialSignIn(page);
  await page.goto('/sign-in?callbackURL=https%3A%2F%2Fevil.example%2F');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveTitle(GOOGLE_STUB_TITLE);
  expect(bodies[0]).toMatchObject({ callbackURL: '/' });
});

test('a signed-in user lands on the dashboard, and sign-in sends them on', async ({
  page,
  signIn,
}) => {
  const user = await signIn();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shares');
  await expect(
    page
      .getByRole('navigation', { name: 'Main' })
      .filter({ visible: true })
      .getByRole('link', { name: /Shares/ }),
  ).toHaveAttribute('aria-current', 'page');
  await page.goto('/sign-in?callbackURL=%2F');
  await expect(page).toHaveURL(/\/$/);
  expect(user.email).toContain('@');
});

test('starting Google sign-in sends the browser to Google with our client and callback', async ({
  page,
}) => {
  await page.goto('/');
  const { url } = await page.evaluate(async () => {
    const res = await fetch('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'google', callbackURL: '/' }),
    });
    return (await res.json()) as { url: string };
  });
  const google = new URL(url);
  expect(google.origin).toBe('https://accounts.google.com');
  expect(google.searchParams.get('client_id')).toBe(E2E_ENV.GOOGLE_CLIENT_ID);
  expect(google.searchParams.get('redirect_uri')).toBe(
    `${E2E_ENV.APP_URL}/api/auth/callback/google`,
  );
  expect(google.searchParams.get('code_challenge_method')).toBe('S256');
  expect(google.searchParams.get('prompt')).toBe('select_account');

  // The stub answers instead of Google.
  await page.goto(url);
  await expect(page).toHaveTitle(GOOGLE_STUB_TITLE);
});

test('a mocked Google sign-in gives a real session', async ({ page, signIn }) => {
  const user = await signIn();
  const res = await page.request.get('/api/auth/get-session');
  expect(res.ok()).toBe(true);
  const body = await res.json();
  expect(body.user).toMatchObject({ id: user.id, email: user.email });
});

test('without a session there is no user', async ({ page }) => {
  const res = await page.request.get('/api/auth/get-session');
  expect(await res.json()).toBeNull();
});

test('a real session cookie signed with the wrong secret is rejected', async ({
  page,
  context,
  db,
}) => {
  const user = await createUser(db);
  const forged = await createSession(db, user, 'attacker-guess-of-the-secret-0123456789abcdef');
  await context.addCookies([
    { name: forged.cookieName, value: forged.cookieValue, url: E2E_ENV.APP_URL },
  ]);
  const res = await page.request.get('/api/auth/get-session');
  expect(await res.json()).toBeNull();
});
