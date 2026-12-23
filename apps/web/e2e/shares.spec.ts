import { createEntry, createGrant, createShare, createUser } from '@context-bridge/testing';
import { expect, test } from './fixtures';

/** Shares list and sent share detail (Figma 4.1 to 4.2c; issue #12). Every test uses a new user. */

const DAY = 24 * 60 * 60 * 1000;

test('lists sent shares, filters by status and searches titles (4.1, 4.1e, 4.1h)', async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const friend = await createUser(db);
  const live = await createEntry(db, me, { title: 'Roadmap review', type: 'meeting_recap' });
  const gone = await createEntry(db, me, { title: 'Old hiring plan', type: 'notes' });
  await createShare(db, me, { entry: live, recipients: [friend] });
  await createShare(db, me, {
    entry: gone,
    recipients: ['new.person@example.test'],
    revokedAt: new Date(),
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shares');
  await expect(page.getByRole('link', { name: /Roadmap review/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Old hiring plan/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Revoked 1' }).click();
  await expect(page).toHaveURL(/status=revoked/);
  await expect(page.getByRole('link', { name: /Roadmap review/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Old hiring plan/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Expiring soon 0' }).click();
  await expect(
    page.getByRole('heading', { name: 'No sent shares match “Expiring soon”' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Clear filter' }).click();
  await expect(page).toHaveURL(/\/$/);

  const search = page.getByRole('searchbox', { name: 'Search shares by title' });
  await search.fill('roadmap');
  await search.press('Enter');
  await expect(page.getByRole('link', { name: /Old hiring plan/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Roadmap review/ }).first()).toBeVisible();

  await search.fill('nothing like this');
  await search.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'No sent shares match “nothing like this”' }),
  ).toBeVisible();
});

test('a recipient shows only their email until they fetch (backend #47)', async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const friend = await createUser(db);
  const { share } = await createShare(db, me, { recipients: [friend] });
  await page.goto(`/sent/${share.shareId}`);
  const recipients = page.getByRole('region', { name: 'Recipients' });
  await expect(recipients.getByText(friend.email)).toBeVisible();
  await expect(recipients.getByText(friend.name)).toHaveCount(0);
  await expect(recipients.getByText('Not fetched yet')).toBeVisible();
});

test('the sender changes the expiry with a quick pick (4.2)', async ({ page, db, signIn }) => {
  const me = await signIn();
  const createdAt = new Date(Date.now() - DAY);
  const { share } = await createShare(db, me, { recipients: ['a@example.test'], createdAt });
  await page.goto(`/sent/${share.shareId}`);
  const expiry = page.getByRole('region', { name: 'Expiry' });
  await expect(expiry.getByRole('button', { name: '30 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const save = expiry.getByRole('button', { name: 'Save expiry' });
  await expect(save).toBeDisabled();

  await expiry.getByRole('button', { name: '90 days' }).click();
  await save.click();
  await expect(expiry.getByText(/90 days after sharing/)).toBeVisible();
});

test('a date past one year shows the 4.2a error and cannot be saved', async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const { share } = await createShare(db, me, { recipients: ['a@example.test'] });
  await page.goto(`/sent/${share.shareId}`);
  const expiry = page.getByRole('region', { name: 'Expiry' });
  const tooLate = new Date(Date.now() + 400 * DAY).toISOString().slice(0, 10);
  await expiry.getByLabel('Expires on').fill(tooLate);
  await expect(expiry.getByRole('alert')).toContainText('A share can last at most 1 year.');
  await expect(expiry.getByRole('button', { name: 'Save expiry' })).toBeDisabled();
});

test('revoke asks first, then the share shows as revoked (4.2b, 4.2c)', async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const { share } = await createShare(db, me, { recipients: ['a@example.test', 'b@example.test'] });
  await page.goto(`/sent/${share.shareId}`);
  await page.getByRole('button', { name: 'Revoke share' }).click();
  await expect(page.getByRole('heading', { name: 'Revoke this share?' })).toBeVisible();
  await expect(page.getByText('Both recipients lose access straight away.')).toBeVisible();

  await page.getByRole('button', { name: 'Yes, revoke' }).click();
  await expect(page.getByText(/Revoked on .* UTC\. Recipients can no longer fetch/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Revoke/ })).toHaveCount(0);
  await expect(page.getByText(`Revoked by ${me.name}`)).toBeVisible();
});

test("another user's share and a received share answer 404 on /sent", async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const other = await createUser(db);
  const { share: theirs } = await createShare(db, other, { recipients: ['x@example.test'] });
  const { share: toMe } = await createShare(db, other, { recipients: [me] });
  for (const id of [theirs.shareId, toMe.shareId]) {
    const res = await page.goto(`/sent/${id}`);
    expect(res?.status()).toBe(404);
  }
});

test('the Received tab explains an empty list (4.1c)', async ({ page, db, signIn }) => {
  const me = await signIn();
  // With a tool connected, Shares shows the tabs rather than the getting-started screen (1.2).
  await createGrant(db, me);
  await page.goto('/?tab=received');
  await expect(page.getByRole('heading', { name: 'Nothing shared with you yet' })).toBeVisible();
  await expect(page.getByText(`When someone shares context with ${me.email}`)).toBeVisible();
});

test('a new account sees how to get started (1.2)', async ({ page, signIn }) => {
  const me = await signIn();
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Connect an AI tool to start sharing' }),
  ).toBeVisible();
  await expect(page.getByText(`Shares sent to ${me.email} will appear here too.`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Connect an AI tool' }).click();
  await expect(page).toHaveURL(/\/tools\/connect$/);
});
