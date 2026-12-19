/**
 * Every read of a share goes through here, so the access rule lives in one place:
 * a share is readable only by its sender and its recipients, and never after revoke or expiry.
 *
 * A recipient is matched by user id, or, before their account was linked, by their verified
 * sign-in email (lower-cased). Callers must answer every refusal the same way, whatever the reason.
 */
import { and, desc, eq, gt, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { auditEvents, contextEntries, shareRecipients, shares, users } from '../schema';
import type { Database } from './client';

export interface Viewer {
  id: string;
  email: string;
  emailVerified: boolean;
}

export async function getViewer(db: Database, userId: string): Promise<Viewer | null> {
  const [u] = await db
    .select({ id: users.id, email: users.email, emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u ? { ...u, email: u.email.toLowerCase() } : null;
}

/** share_recipients rows that belong to the viewer. */
export function recipientIsViewer(viewer: Viewer): SQL {
  const byId = eq(shareRecipients.userId, viewer.id);
  if (!viewer.emailVerified) return byId;
  return or(byId, and(isNull(shareRecipients.userId), eq(shareRecipients.email, viewer.email)))!;
}

export interface ReadableShare {
  sharePk: string;
  shareId: string;
  role: 'sender' | 'recipient';
  /** The viewer's recipient row, when they are a recipient. */
  recipientId: string | null;
  entry: {
    id: string;
    type: string;
    title: string;
    markdown: string;
    tags: string[];
    sourceTool: string | null;
  };
  sender: { id: string; name: string; email: string };
  createdAt: Date;
  expiresAt: Date;
}

/** The share with its content, or null for any reason the viewer may not read it. */
export async function getReadableShare(
  db: Database,
  viewer: Viewer,
  shareId: string,
  now = new Date(),
): Promise<ReadableShare | null> {
  const [row] = await db
    .select({
      sharePk: shares.id,
      shareId: shares.shareId,
      senderId: shares.senderId,
      createdAt: shares.createdAt,
      expiresAt: shares.expiresAt,
      entryId: contextEntries.id,
      type: contextEntries.type,
      title: contextEntries.title,
      markdown: contextEntries.markdown,
      tags: contextEntries.tags,
      sourceTool: contextEntries.sourceTool,
      senderName: users.name,
      senderEmail: users.email,
    })
    .from(shares)
    .innerJoin(contextEntries, eq(contextEntries.id, shares.entryId))
    .innerJoin(users, eq(users.id, shares.senderId))
    .where(and(eq(shares.shareId, shareId), isNull(shares.revokedAt), gt(shares.expiresAt, now)))
    .limit(1);
  if (!row) return null;

  let recipientId: string | null = null;
  if (row.senderId !== viewer.id) {
    const [r] = await db
      .select({ id: shareRecipients.id })
      .from(shareRecipients)
      .where(and(eq(shareRecipients.sharePk, row.sharePk), recipientIsViewer(viewer)))
      .limit(1);
    if (!r) return null;
    recipientId = r.id;
  }

  return {
    sharePk: row.sharePk,
    shareId: row.shareId,
    role: recipientId ? 'recipient' : 'sender',
    recipientId,
    entry: {
      id: row.entryId,
      type: row.type,
      title: row.title,
      markdown: row.markdown,
      tags: row.tags,
      sourceTool: row.sourceTool,
    },
    sender: { id: row.senderId, name: row.senderName, email: row.senderEmail },
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
}

/**
 * A recipient fetched (MCP) or downloaded (dashboard) the share. Sets `first_fetched_at` once,
 * links the recipient row to the account, and audits the first time only. Never notifies anyone.
 */
export async function recordRecipientFetch(
  db: Database,
  input: {
    recipientId: string;
    sharePk: string;
    viewerId: string;
    via: 'share.fetched' | 'share.downloaded';
  },
  now = new Date(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const first = await tx
      .update(shareRecipients)
      .set({ firstFetchedAt: now, userId: input.viewerId })
      .where(and(eq(shareRecipients.id, input.recipientId), isNull(shareRecipients.firstFetchedAt)))
      .returning({ id: shareRecipients.id });
    if (first.length === 0) return;
    await tx.insert(auditEvents).values({
      actorId: input.viewerId,
      sharePk: input.sharePk,
      action: input.via,
      metadata: { recipientId: input.recipientId },
    });
  });
}

// ---------------------------------------------------------------------------
// Lists (metadata only, never content)
// ---------------------------------------------------------------------------

export interface ShareListRow {
  sharePk: string;
  shareId: string;
  title: string;
  type: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  sender: { id: string; name: string; email: string };
  /** Sent list: every recipient. Received list: the viewer only. */
  recipients: { email: string; firstFetchedAt: Date | null }[];
}

/** Upper bound on rows one list call considers; paging happens over this window. */
export const LIST_WINDOW = 2000;

/**
 * All shares the viewer sent, or received, newest first, any status. Filtering and sorting use
 * the shared status rules (packages/shared/src/status.ts) in the caller.
 */
export async function listShareRows(
  db: Database,
  viewer: Viewer,
  direction: 'sent' | 'received',
): Promise<ShareListRow[]> {
  const base = db
    .select({
      sharePk: shares.id,
      shareId: shares.shareId,
      title: contextEntries.title,
      type: contextEntries.type,
      createdAt: shares.createdAt,
      expiresAt: shares.expiresAt,
      revokedAt: shares.revokedAt,
      senderId: users.id,
      senderName: users.name,
      senderEmail: users.email,
    })
    .from(shares)
    .innerJoin(contextEntries, eq(contextEntries.id, shares.entryId))
    .innerJoin(users, eq(users.id, shares.senderId));

  const rows =
    direction === 'sent'
      ? await base
          .where(eq(shares.senderId, viewer.id))
          .orderBy(desc(shares.createdAt))
          .limit(LIST_WINDOW)
      : await base
          .where(
            sql`exists (select 1 from ${shareRecipients} where ${shareRecipients.sharePk} = ${shares.id} and ${recipientIsViewer(viewer)})`,
          )
          .orderBy(desc(shares.createdAt))
          .limit(LIST_WINDOW);
  if (rows.length === 0) return [];

  const recipientRows = await db
    .select({
      sharePk: shareRecipients.sharePk,
      email: shareRecipients.email,
      firstFetchedAt: shareRecipients.firstFetchedAt,
    })
    .from(shareRecipients)
    .where(
      direction === 'sent'
        ? inArray(
            shareRecipients.sharePk,
            rows.map((r) => r.sharePk),
          )
        : and(
            inArray(
              shareRecipients.sharePk,
              rows.map((r) => r.sharePk),
            ),
            recipientIsViewer(viewer),
          ),
    );
  const bySharePk = new Map<string, ShareListRow['recipients']>();
  for (const r of recipientRows) {
    const list = bySharePk.get(r.sharePk) ?? [];
    list.push({ email: r.email, firstFetchedAt: r.firstFetchedAt });
    bySharePk.set(r.sharePk, list);
  }

  return rows.map((r) => ({
    sharePk: r.sharePk,
    shareId: r.shareId,
    title: r.title,
    type: r.type,
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    revokedAt: r.revokedAt,
    sender: { id: r.senderId, name: r.senderName, email: r.senderEmail },
    recipients: bySharePk.get(r.sharePk) ?? [],
  }));
}

// ---------------------------------------------------------------------------
// Revoke
// ---------------------------------------------------------------------------

export type RevokeResult = 'revoked' | 'already_revoked' | 'not_found';

/** Only the sender can revoke. Takes effect at once on every read path. */
export async function revokeShareAsSender(
  db: Database,
  senderId: string,
  shareId: string,
  now = new Date(),
): Promise<RevokeResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(shares)
      .set({ revokedAt: now })
      .where(
        and(eq(shares.shareId, shareId), eq(shares.senderId, senderId), isNull(shares.revokedAt)),
      )
      .returning({ id: shares.id });
    if (row) {
      await tx.insert(auditEvents).values({
        actorId: senderId,
        sharePk: row.id,
        action: 'share.revoked',
        metadata: { shareId },
      });
      return 'revoked';
    }
    const [existing] = await tx
      .select({ id: shares.id })
      .from(shares)
      .where(and(eq(shares.shareId, shareId), eq(shares.senderId, senderId)))
      .limit(1);
    return existing ? 'already_revoked' : 'not_found';
  });
}
