import type { APIRequestContext } from '@playwright/test';
import { expect, test } from './fixtures';
import { E2E_ENV } from './env';

/** OAuth consent screen (Figma 1.4, 1.4a, 1.4b; issue #6) against the real authorization server. */

const REDIRECT = 'https://tool.example/callback';

async function registerClient(request: APIRequestContext) {
  const res = await request.post('/oauth/register', {
    data: { client_name: 'Claude', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { client_id: string }).client_id;
}

function consentPath(clientId: string) {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
    resource: E2E_ENV.MCP_RESOURCE_URL,
    state: 'st-123',
    scope: 'share read revoke',
  });
  return `/oauth/consent?${q}`;
}

test('a signed-out visitor signs in first and comes back to consent', async ({ page }) => {
  const clientId = await registerClient(page.request);
  await page.goto(consentPath(clientId));
  await expect(page).toHaveURL(/\/sign-in\?callbackURL=%2Foauth%2Fconsent/);
});

test('a self-registered tool shows the unverified name and warning (1.4b)', async ({
  page,
  signIn,
}) => {
  const user = await signIn();
  const clientId = await registerClient(page.request);
  await page.goto(consentPath(clientId));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    '“Claude” wants to access your context-bridge account',
  );
  await expect(page.getByText('Unverified name')).toBeVisible();
  await expect(page.getByText('Will return to tool.example')).toBeVisible();
  await expect(page.getByText('Check this is the tool you are connecting')).toBeVisible();
  await expect(page.getByText(`Signed in as ${user.email}`)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Share context/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Read shared context/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Revoke shares/ })).not.toBeChecked();
});

test('nothing ticked blocks Allow (1.4a), and Allow sends the ticked scopes', async ({
  page,
  signIn,
}) => {
  await signIn();
  const clientId = await registerClient(page.request);
  await page.goto(consentPath(clientId));
  const allow = page.getByRole('button', { name: 'Allow access' });

  await page.getByRole('checkbox', { name: /Share context/ }).uncheck();
  await page.getByRole('checkbox', { name: /Read shared context/ }).uncheck();
  await expect(allow).toBeDisabled();
  await expect(page.getByText('Pick at least one permission, or choose Deny.')).toBeVisible();

  await page.getByRole('checkbox', { name: /Read shared context/ }).check();
  await expect(allow).toBeEnabled();

  const back = page.waitForRequest((r) => r.url().startsWith(REDIRECT));
  await page.route(`${REDIRECT}**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>tool</title>' }),
  );
  await allow.click();
  const url = new URL((await back).url());
  expect(url.searchParams.get('code')).toBeTruthy();
  expect(url.searchParams.get('state')).toBe('st-123');
});

test('Deny returns access_denied to the tool', async ({ page, signIn }) => {
  await signIn();
  const clientId = await registerClient(page.request);
  await page.goto(consentPath(clientId));
  const back = page.waitForRequest((r) => r.url().startsWith(REDIRECT));
  await page.route(`${REDIRECT}**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>tool</title>' }),
  );
  await page.getByRole('button', { name: 'Deny' }).click();
  expect(new URL((await back).url()).searchParams.get('error')).toBe('access_denied');
});

test('an invalid request explains what to do', async ({ page, signIn }) => {
  await signIn();
  await page.goto('/oauth/consent?client_id=unknown');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Can't connect this AI tool");
  await expect(
    page.getByRole('alert').filter({ hasText: "This connection request isn't valid" }),
  ).toBeVisible();
});
