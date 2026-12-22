import { createEntry, createShare, createUser } from '@context-bridge/testing';
import { expect, test } from './fixtures';

/** Received share view (Figma 3.2, 3.3, 3.3a; issue #13). Every test uses a new user. */

test('a live share offers the prompt, the share ID and the download, never the content (3.2)', async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const sender = await createUser(db);
  const entry = await createEntry(db, sender, {
    title: 'Payments API spec',
    markdown: '# Payments\n\nSecret body text.',
  });
  const { share } = await createShare(db, sender, { entry, recipients: [me] });
  await page.goto(`/received/${share.shareId}`);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Payments API spec');
  await expect(page.getByText(`share ID ${share.shareId}`)).toBeVisible();
  await expect(page.getByText('Secret body text.')).toHaveCount(0);

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download .md' }).click();
  expect((await download).suggestedFilename()).toBe(`context-bridge-${share.shareId}.md`);

  await page.reload();
  await expect(page.getByText('Fetched by you')).toBeVisible();
});

test('a revoked share explains why the download is unavailable (3.3)', async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const sender = await createUser(db);
  const { share } = await createShare(db, sender, { recipients: [me], revokedAt: new Date() });
  await page.goto(`/received/${share.shareId}`);
  await expect(page.getByRole('alert').filter({ hasText: 'revoked this share' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Download .md' })).toHaveCount(0);
  expect((await page.request.get(`/api/shares/${share.shareId}/download`)).status()).toBe(404);
});

test('an expired share shows the expiry banner (3.3a)', async ({ page, db, signIn }) => {
  const me = await signIn();
  const sender = await createUser(db);
  const createdAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  const { share } = await createShare(db, sender, { recipients: [me], createdAt });
  await page.goto(`/received/${share.shareId}`);
  await expect(page.getByText(/^This share expired on/)).toBeVisible();
  await expect(page.getByText('Unavailable after expiry')).toBeVisible();
});

test("someone else's share answers 404, and the sender lands on their detail", async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  const other = await createUser(db);
  const { share: notMine } = await createShare(db, other, { recipients: ['x@example.test'] });
  expect((await page.goto(`/received/${notMine.shareId}`))?.status()).toBe(404);

  const { share: mine } = await createShare(db, me, { recipients: [other] });
  await page.goto(`/received/${mine.shareId}`);
  await expect(page).toHaveURL(new RegExp(`/sent/${mine.shareId}$`));
});
