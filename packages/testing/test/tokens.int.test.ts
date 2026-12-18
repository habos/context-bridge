import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createGrant,
  createTestDatabase,
  createUser,
  TEST_MCP_RESOURCE,
  type TestDatabase,
} from '../src';
import { verifyAccessToken } from '@context-bridge/db';
import { schema } from '@context-bridge/db';
const { oauthGrants } = schema;

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.drop());

describe('verifyAccessToken', () => {
  it('accepts a live token for its own resource and user', async () => {
    const user = await createUser(t.db);
    const g = await createGrant(t.db, user);
    expect(await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE)).toMatchObject({
      userId: user.id,
    });
  });

  it.each([
    ['an expired token', { accessTtlMs: -1000 }],
    ['a revoked token', { tokenRevokedAt: new Date() }],
    ['a token on a revoked grant (disconnected AI tool)', { grantRevokedAt: new Date() }],
  ])('refuses %s', async (_label, opts) => {
    const g = await createGrant(t.db, await createUser(t.db), opts);
    expect(await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE)).toBeNull();
  });

  it('refuses a token minted for another resource', async () => {
    const g = await createGrant(t.db, await createUser(t.db), {
      resource: 'https://other.example/mcp',
    });
    expect(await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE)).toBeNull();
  });

  it('refuses a refresh token used as an access token', async () => {
    const g = await createGrant(t.db, await createUser(t.db));
    expect(await verifyAccessToken(t.db, g.refreshToken, TEST_MCP_RESOURCE)).toBeNull();
  });

  it('refuses an unknown token', async () => {
    expect(await verifyAccessToken(t.db, 'not-a-token', TEST_MCP_RESOURCE)).toBeNull();
  });

  it('stops accepting a token as soon as its grant is revoked', async () => {
    const g = await createGrant(t.db, await createUser(t.db));
    await t.db
      .update(oauthGrants)
      .set({ revokedAt: new Date() })
      .where(eq(oauthGrants.id, g.grant.id));
    expect(await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE)).toBeNull();
  });
});
