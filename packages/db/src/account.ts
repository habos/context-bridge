/**
 * Account settings data (issue #11, Figma 4.3 Connected AI tools and 4.4 Account):
 * connected tools (OAuth grants), export, and account deletion. Every function is scoped to one user.
 */
import { and, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm';
import {
  auditEvents,
  contextEntries,
  oauthClients,
  oauthGrants,
  rateLimits,
  shareRecipients,
  shares,
  users,
  verifications,
} from '../schema';
import type { Database } from './client';
import { revokeGrantTokens } from './oauth';
import { recipientIsViewer, recordRecipientFetch, type Viewer } from './share-access';

// ---------------------------------------------------------------------------
// Connected AI tools
// ---------------------------------------------------------------------------

export interface ConnectedTool {
  grantId: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  connectedAt: Date;
  lastUsedAt: Date | null;
}

/** Live grants of one user, most recently used first. */
export async function listConnectedTools(db: Database, userId: string): Promise<ConnectedTool[]> {
  return db
    .select({
      grantId: oauthGrants.id,
      clientId: oauthGrants.clientId,
      clientName: oauthClients.name,
      scopes: oauthGrants.scopes,
      connectedAt: oauthGrants.createdAt,
      lastUsedAt: oauthGrants.lastUsedAt,
    })
    .from(oauthGrants)
    .innerJoin(oauthClients, eq(oauthClients.id, oauthGrants.clientId))
    .where(and(eq(oauthGrants.userId, userId), isNull(oauthGrants.revokedAt)))
    .orderBy(sql`${oauthGrants.lastUsedAt} desc nulls last`, desc(oauthGrants.createdAt));
}

/**
 * Change the scopes of one of the user's live grants. Takes effect at once: tokens read their
 * scopes from the grant (ADR 0002). The caller has checked `scopes` is a non-empty subset of SCOPES.
 */
export async function changeGrantScopes(
  db: Database,
  userId: string,
  grantId: string,
  scopes: string[],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(oauthGrants)
      .set({ scopes })
      .where(
        and(
          eq(oauthGrants.id, grantId),
          eq(oauthGrants.userId, userId),
          isNull(oauthGrants.revokedAt),
        ),
      )
      .returning({ clientId: oauthGrants.clientId });
    if (!row) return false;
    await tx.insert(auditEvents).values({
      actorId: userId,
      action: 'grant.scopes_changed',
      metadata: { grantId, clientId: row.clientId, scopes: scopes.join(' ') },
    });
    return true;
  });
}

/** Disconnect a tool: revoke the grant and every token it issued. */
export async function disconnectTool(
  db: Database,
  userId: string,
  grantId: string,
  now = new Date(),
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(oauthGrants)
      .set({ revokedAt: now })
      .where(
        and(
          eq(oauthGrants.id, grantId),
          eq(oauthGrants.userId, userId),
          isNull(oauthGrants.revokedAt),
        ),
      )
      .returning({ clientId: oauthGrants.clientId });
    if (!row) return false;
    await revokeGrantTokens(tx, grantId, now);
    await tx.insert(auditEvents).values({
      actorId: userId,
      action: 'grant.revoked',
      metadata: { grantId, clientId: row.clientId },
    });
    return true;
  });
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export interface ExportedShare {
  shareId: string;
  title: string;
  type: string;
  tags: string[];
  sourceTool: string | null;
  sharedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  /** Null for a share that is revoked or expired: its content is no longer readable. */
  markdown: string | null;
  sender: { name: string; email: string };
  /** Sent: every recipient. Received: only the viewer. */
  recipients: { email: string; fetchedAt: Date | null }[];
}

export interface AccountExport {
  user: { name: string; email: string; createdAt: Date };
  sent: ExportedShare[];
  received: ExportedShare[];
}

/**
 * Everything the user may read, for the instant zip export: metadata of every share they sent or
 * received, and content only for live shares, because a share is never readable after revoke or
 * expiry, not even by its sender (CLAUDE.md hard rules).
 * Exporting a live received share counts as fetching it, like a download.
 */
export async function exportAccount(
  db: Database,
  viewer: Viewer,
  now = new Date(),
): Promise<AccountExport | null> {
  const [user] = await db
    .select({ name: users.name, email: users.email, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, viewer.id))
    .limit(1);
  if (!user) return null;

  const base = {
    sharePk: shares.id,
    shareId: shares.shareId,
    title: contextEntries.title,
    type: contextEntries.type,
    tags: contextEntries.tags,
    sourceTool: contextEntries.sourceTool,
    markdown: contextEntries.markdown,
    sharedAt: shares.createdAt,
    expiresAt: shares.expiresAt,
    revokedAt: shares.revokedAt,
    senderName: users.name,
    senderEmail: users.email,
  };

  const sentRows = await db
    .select(base)
    .from(shares)
    .innerJoin(contextEntries, eq(contextEntries.id, shares.entryId))
    .innerJoin(users, eq(users.id, shares.senderId))
    .where(eq(shares.senderId, viewer.id))
    .orderBy(desc(shares.createdAt));

  const receivedRows = await db
    .select({
      ...base,
      recipientId: shareRecipients.id,
      recipientEmail: shareRecipients.email,
      fetchedAt: shareRecipients.firstFetchedAt,
    })
    .from(shareRecipients)
    .innerJoin(shares, eq(shares.id, shareRecipients.sharePk))
    .innerJoin(contextEntries, eq(contextEntries.id, shares.entryId))
    .innerJoin(users, eq(users.id, shares.senderId))
    .where(recipientIsViewer(viewer))
    .orderBy(desc(shares.createdAt));

  const sentRecipients = sentRows.length
    ? await db
        .select({
          sharePk: shareRecipients.sharePk,
          email: shareRecipients.email,
          fetchedAt: shareRecipients.firstFetchedAt,
        })
        .from(shareRecipients)
        .where(
          inArray(
            shareRecipients.sharePk,
            sentRows.map((r) => r.sharePk),
          ),
        )
    : [];
  const bySharePk = new Map<string, { email: string; fetchedAt: Date | null }[]>();
  for (const r of sentRecipients) {
    const list = bySharePk.get(r.sharePk) ?? [];
    list.push({ email: r.email, fetchedAt: r.fetchedAt });
    bySharePk.set(r.sharePk, list);
  }

  const shape = (r: (typeof sentRows)[number], markdown: string | null) => ({
    shareId: r.shareId,
    title: r.title,
    type: r.type,
    tags: r.tags,
    sourceTool: r.sourceTool,
    sharedAt: r.sharedAt,
    expiresAt: r.expiresAt,
    revokedAt: r.revokedAt,
    markdown,
    sender: { name: r.senderName, email: r.senderEmail },
  });

  const isLive = (r: { revokedAt: Date | null; expiresAt: Date }) =>
    r.revokedAt === null && r.expiresAt.getTime() > now.getTime();
  const sentPks = new Set(sentRows.map((r) => r.sharePk));

  const received: ExportedShare[] = [];
  for (const r of receivedRows) {
    // A share the viewer both sent and received is exported once, under sent.
    if (sentPks.has(r.sharePk)) continue;
    const live = isLive(r);
    let fetchedAt = r.fetchedAt;
    if (live && !fetchedAt) {
      await recordRecipientFetch(
        db,
        {
          recipientId: r.recipientId,
          sharePk: r.sharePk,
          viewerId: viewer.id,
          via: 'share.downloaded',
        },
        now,
      );
      fetchedAt = now;
    }
    received.push({
      ...shape(r, live ? r.markdown : null),
      recipients: [{ email: r.recipientEmail, fetchedAt }],
    });
  }

  await db.insert(auditEvents).values({
    actorId: viewer.id,
    action: 'account.exported',
    metadata: { sent: sentRows.length, received: received.length },
  });

  return {
    user,
    sent: sentRows.map((r) => ({
      ...shape(r, isLive(r) ? r.markdown : null),
      recipients: bySharePk.get(r.sharePk) ?? [],
    })),
    received,
  };
}

// ---------------------------------------------------------------------------
// Delete account
// ---------------------------------------------------------------------------

/**
 * Delete the user and everything they own, in one transaction. Foreign keys cascade from the user
 * row to sessions, Google accounts, OAuth grants (and their codes and tokens), context entries
 * (with their embeddings and search vectors), and the shares they sent (with recipients and
 * audit rows). On shares sent *to* them, their recipient row stays for the sender's records but is
 * unlinked from the account (`user_id` set null). Rate-limit counters and pending sign-in
 * verifications keyed by the user are removed too.
 */
export async function deleteAccount(db: Database, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .for('update');
    if (!user) return false;
    await tx
      .delete(rateLimits)
      .where(or(like(rateLimits.key, `%:${escapeLike(userId)}:%`), eq(rateLimits.key, userId)));
    await tx
      .delete(verifications)
      .where(or(eq(verifications.identifier, user.email), eq(verifications.identifier, userId)));
    await tx.delete(users).where(eq(users.id, userId));
    return true;
  });
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
