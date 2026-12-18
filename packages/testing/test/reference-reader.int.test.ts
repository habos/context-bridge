import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, exists, gt, isNull, or, sql } from 'drizzle-orm';
import { schema, type Database } from '@context-bridge/db';
import { normalizeShareId } from '@context-bridge/shared';
import { createTestDatabase, type TestDatabase } from '../src/database';
import {
  describeShareAccess,
  SHARE_ACCESS_CASES,
  shareAccessHarness,
  type ShareReader,
} from '../src/access';

const { shares, shareRecipients, contextEntries } = schema;

/**
 * A minimal reader that follows the access rule. It is a spec, not production code: get_context
 * (#8) and the dashboard routes (#10) run the same suite against their real readers.
 */
async function referenceRead(
  db: Database,
  userId: string,
  rawShareId: string,
  checks = { revoke: true, expiry: true, membership: true },
) {
  const shareId = normalizeShareId(rawShareId);
  if (!shareId) return null;
  const recipient = db
    .select({ one: sql`1` })
    .from(shareRecipients)
    .where(and(eq(shareRecipients.sharePk, shares.id), eq(shareRecipients.userId, userId)));
  const [row] = await db
    .select({ shareId: shares.shareId, markdown: contextEntries.markdown })
    .from(shares)
    .innerJoin(contextEntries, eq(contextEntries.id, shares.entryId))
    .where(
      and(
        eq(shares.shareId, shareId),
        checks.revoke ? isNull(shares.revokedAt) : undefined,
        checks.expiry ? gt(shares.expiresAt, sql`now()`) : undefined,
        checks.membership ? or(eq(shares.senderId, userId), exists(recipient)) : undefined,
      ),
    )
    .limit(1);
  return row ?? null;
}

describeShareAccess('reference reader', {
  read: ({ db, user, shareId }) => referenceRead(db, user.id, shareId),
});

/** The suite must catch each classic mistake. */
describe('negative access suite catches broken readers', () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await createTestDatabase();
  });
  afterAll(() => t.drop());

  async function failingCases(read: ShareReader) {
    const h = await shareAccessHarness(t, { read });
    const failed: string[] = [];
    for (const c of SHARE_ACCESS_CASES) await c.run(h).catch(() => failed.push(c.name));
    return failed;
  }

  it('flags a reader that ignores revoke', async () => {
    const failed = await failingCases(({ db, user, shareId }) =>
      referenceRead(db, user.id, shareId, { revoke: false, expiry: true, membership: true }),
    );
    expect(failed).toContain('refuses a recipient after revoke');
    expect(failed).toContain('refuses the sender after revoke');
  });

  it('flags a reader that ignores expiry', async () => {
    const failed = await failingCases(({ db, user, shareId }) =>
      referenceRead(db, user.id, shareId, { revoke: true, expiry: false, membership: true }),
    );
    expect(failed).toContain('refuses a recipient after expiry');
  });

  it('flags a reader that trusts the share ID alone', async () => {
    const failed = await failingCases(({ db, user, shareId }) =>
      referenceRead(db, user.id, shareId, { revoke: true, expiry: true, membership: false }),
    );
    expect(failed).toContain('refuses another signed-in user');
    expect(failed).toContain("does not leak one recipient's access to another share");
  });

  it('flags a reader that refuses everything', async () => {
    const failed = await failingCases(async () => null);
    expect(failed).toContain('lets a recipient read a live share');
  });

  it('flags denials that reveal why', async () => {
    const failed = await failingCases(async ({ db, user, shareId }) => {
      const row = await referenceRead(db, user.id, shareId);
      if (row) return row;
      const [s] = await db.select().from(shares).where(eq(shares.shareId, shareId)).limit(1);
      throw new Error(s?.revokedAt ? 'Share was revoked' : 'Share not found');
    });
    expect(failed).toEqual([
      'gives the same answer for every denial, so none reveals that a share exists',
    ]);
  });
});
