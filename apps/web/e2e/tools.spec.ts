import { eq } from 'drizzle-orm';
import { schema } from '@context-bridge/db';
import { createGrant } from '@context-bridge/testing';
import { E2E_ENV } from './env';
import { expect, test } from './fixtures';

/** Connected AI tools and connect steps (Figma 4.3, 1.3, 1.3b; issue #14). */

test('edits a tool’s scopes and disconnects it (4.3)', async ({ page, db, signIn }) => {
  const me = await signIn();
  const { grant } = await createGrant(db, me, { clientName: 'Claude', scopes: ['share', 'read'] });
  await page.goto('/tools');

  const card = page.getByRole('listitem').filter({ hasText: 'Claude' });
  await card.getByRole('button', { name: 'Edit scopes' }).click();
  const save = card.getByRole('button', { name: 'Save scopes' });
  await expect(save).toBeDisabled();
  await card.getByRole('checkbox', { name: /Revoke shares/ }).check();
  await save.click();
  await expect(card.getByRole('button', { name: 'Edit scopes' })).toBeVisible();
  await expect(card.getByText('revoke', { exact: true })).toBeVisible();
  const [saved] = await db
    .select({ scopes: schema.oauthGrants.scopes })
    .from(schema.oauthGrants)
    .where(eq(schema.oauthGrants.id, grant.id));
  expect([...saved!.scopes].sort()).toEqual(['read', 'revoke', 'share']);

  await card.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByRole('heading', { name: 'No AI tools connected yet' })).toBeVisible();
});

test('shows each tool’s steps with this server’s URL and waits for the connection (1.3)', async ({
  page,
  db,
  signIn,
}) => {
  const me = await signIn();
  await page.goto('/tools/connect');
  await expect(page.getByRole('heading', { name: '3. Add it in Claude' })).toBeVisible();
  await expect(page.getByText(E2E_ENV.MCP_RESOURCE_URL, { exact: true })).toBeVisible();

  await page.getByText('Claude Code', { exact: true }).click();
  await expect(page.getByRole('heading', { name: '3. Add it in Claude Code' })).toBeVisible();
  await expect(
    page.getByText(`claude mcp add --transport http context-bridge ${E2E_ENV.MCP_RESOURCE_URL}`),
  ).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(/Waiting for Claude Code to connect/);

  // The tool finishes OAuth in another window: the page notices and opens Connected AI tools.
  await createGrant(db, me, { clientName: 'Claude Code' });
  await expect(page).toHaveURL(/\/tools$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Claude Code' })).toBeVisible();
});
