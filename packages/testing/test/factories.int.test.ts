import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema, verifyAccessToken } from '@context-bridge/db';
import { isExpired } from '@context-bridge/shared';
import {
  createGrant,
  createShare,
  createTestDatabase,
  createUser,
  expiredShare,
  revokedShare,
  TEST_MCP_RESOURCE,
  type TestDatabase,
} from '../src';

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.drop());

describe('factories', () => {
  it('starts every file on an empty, migrated database', async () => {
    expect(await t.db.select().from(schema.users)).toEqual([]);
    expect(await t.db.select().from(schema.shares)).toEqual([]);
  });

  it('creates a share with linked and not-yet-signed-up recipients', async () => {
    const sender = await createUser(t.db);
    const bob = await createUser(t.db, { email: 'bob@example.test' });
    const { share, recipients } = await createShare(t.db, sender, {
      recipients: [bob, 'New.Person@Example.test'],
    });
    expect(share.senderId).toBe(sender.id);
    expect(recipients.map((r) => [r.email, r.userId])).toEqual([
      ['bob@example.test', bob.id],
      ['new.person@example.test', null],
    ]);
  });

  it('creates expired and revoked shares the database accepts', async () => {
    const sender = await createUser(t.db);
    const expired = await expiredShare(t.db, sender);
    const revoked = await revokedShare(t.db, sender);
    expect(isExpired(expired.share.expiresAt, new Date())).toBe(true);
    expect(revoked.share.revokedAt).toBeInstanceOf(Date);
  });

  it('creates a grant whose access token verifies, and stores only hashes', async () => {
    const user = await createUser(t.db);
    const g = await createGrant(t.db, user, { scopes: ['read'] });
    const verified = await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE);
    expect(verified).toMatchObject({ userId: user.id, clientId: g.clientId, scopes: ['read'] });
    const stored = await t.db
      .select({ hash: schema.oauthTokens.tokenHash })
      .from(schema.oauthTokens)
      .where(eq(schema.oauthTokens.grantId, g.grant.id));
    expect(stored.map((s) => s.hash)).not.toContain(g.accessToken);
  });
});
