import { expect, GOOGLE_STUB_TITLE, test } from './fixtures';
import { createSession, createUser } from '@context-bridge/testing';
import { E2E_ENV } from './env';

/**
 * Smoke tests for sign-in. When the sign-in screen (Figma 1.1, issue #5) lands, the first test
 * should click its "Continue with Google" button instead of calling the API directly.
 */

test('the sign-in page loads without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('context-bridge');
  expect(errors).toEqual([]);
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
