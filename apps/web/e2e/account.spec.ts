import { eq } from 'drizzle-orm';
import { schema } from '@context-bridge/db';
import { createShare } from '@context-bridge/testing';
import { expect, test } from './fixtures';

/** Account settings and delete (Figma 4.4, 4.4a; issue #14). */

test('shows the profile and the export link (4.4)', async ({ page, signIn }) => {
  const me = await signIn();
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Account settings' })).toBeVisible();
  await expect(page.getByText(`${me.email} · signed in with Google`)).toBeVisible();
  const zip = page.getByRole('link', { name: 'Download zip' });
  await expect(zip).toHaveAttribute('href', '/api/account/export');
  await expect(zip).toHaveAttribute('download', /^context-bridge-export-\d{4}-\d{2}-\d{2}\.zip$/);
});

test('deletes the account only after DELETE is typed (4.4a)', async ({ page, db, signIn }) => {
  const me = await signIn();
  await createShare(db, me, { recipients: ['someone@example.test'] });
  await page.goto('/account');

  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(dialog).toContainText('the 1 share you sent');
  await expect(dialog).toContainText('your 0 connected tools');
  const confirm = dialog.getByRole('button', { name: 'Delete account' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Type DELETE to confirm').fill('delete');
  await expect(confirm).toBeDisabled();

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(await db.select().from(schema.users).where(eq(schema.users.id, me.id))).toHaveLength(1);

  await page.getByRole('button', { name: 'Delete account' }).click();
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await confirm.click();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await db.select().from(schema.users).where(eq(schema.users.id, me.id))).toHaveLength(0);
});
