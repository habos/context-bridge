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
import { ExpiryError, resolveExpiry } from '@context-bridge/shared';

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
    /** Name of the AI tool that fetched it, for the sender's audit trail. */
    client?: string | null;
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
      metadata: {
        recipientId: input.recipientId,
        ...(input.client ? { client: input.client.slice(0, 80) } : {}),
      },
    });
  });
}

// ---------------------------------------------------------------------------
// Lists (metadata only, never content)
// ---------------------------------------------------------------------------

/**
 * A recipient's account display name, shown only once they have fetched or downloaded the share.
 * Before that it stays null, so a sender cannot probe whether an address has an account.
 */
export function nameOnceFetched(r: { name: string | null; firstFetchedAt: Date | null }) {
  return r.firstFetchedAt ? r.name : null;
}

export interface ShareListRow {
  sharePk: string;
  shareId: string;
  title: string;
  type: string;
  tags: string[];
  sourceTool: string | null;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  sender: { id: string; name: string; email: string };
  /**
   * Sent list: every recipient. Received list: the viewer only. `name`: see `nameOnceFetched`.
   */
  recipients: { email: string; name: string | null; firstFetchedAt: Date | null }[];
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
      tags: contextEntries.tags,
      sourceTool: contextEntries.sourceTool,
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
      name: users.name,
      firstFetchedAt: shareRecipients.firstFetchedAt,
    })
    .from(shareRecipients)
    .leftJoin(users, eq(users.id, shareRecipients.userId))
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
    list.push({ email: r.email, name: nameOnceFetched(r), firstFetchedAt: r.firstFetchedAt });
    bySharePk.set(r.sharePk, list);
  }

  return rows.map((r) => ({
    sharePk: r.sharePk,
    shareId: r.shareId,
    title: r.title,
    type: r.type,
    tags: r.tags,
    sourceTool: r.sourceTool,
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

// ---------------------------------------------------------------------------
// Dashboard: share detail (metadata, never content) and expiry changes
// ---------------------------------------------------------------------------

/** The audit metadata a sender may see, per action. Everything else stays in the database. */
export interface AuditDetails {
  client?: string;
  expiresAt?: string;
}

function auditDetails(
  action: string,
  metadata: Record<string, string | number | boolean | null> | null,
): AuditDetails {
  const m = metadata ?? {};
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const out: AuditDetails = {};
  if (action === 'share.created' || action === 'share.fetched') {
    const client = str(m.client);
    if (client) out.client = client;
  }
  if (action === 'share.expiry_changed') {
    const expiresAt = str(m.expiresAt);
    if (expiresAt) out.expiresAt = expiresAt;
  }
  return out;
}

export interface ShareDetail {
  sharePk: string;
  shareId: string;
  role: 'sender' | 'recipient';
  title: string;
  type: string;
  tags: string[];
  sourceTool: string | null;
  sender: { name: string; email: string };
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  /** Sender: every recipient. Recipient: only themselves. */
  recipients: {
    id: string;
    email: string;
    /** Display name of the linked account once the recipient has fetched; null before. */
    name: string | null;
    firstFetchedAt: Date | null;
    notifiedAt: Date | null;
  }[];
  /** Sender only: who did what, newest first. Metadata holds ids and codes only. */
  audit: { action: string; actorName: string | null; at: Date; details: AuditDetails }[];
  /** Size of the markdown, computed in SQL so the content is never loaded here. */
  size: { bytes: number; lines: number };
}

/**
 * Metadata of a share the viewer sent or received, in any status: the dashboard still lists a
 * revoked or expired share and shows its state (Figma 3.3, 3.3a, 4.2), but never its content.
 */
export async function getShareDetail(
  db: Database,
  viewer: Viewer,
  shareId: string,
): Promise<ShareDetail | null> {
  const [row] = await db
    .select({
      sharePk: shares.id,
      shareId: shares.shareId,
      senderId: shares.senderId,
      createdAt: shares.createdAt,
      expiresAt: shares.expiresAt,
      revokedAt: shares.revokedAt,
      title: contextEntries.title,
      type: contextEntries.type,
      tags: contextEntries.tags,
      sourceTool: contextEntries.sourceTool,
      sizeBytes: sql<number>`octet_length(${contextEntries.markdown})::int`,
      sizeLines: sql<number>`(length(${contextEntries.markdown}) - length(replace(${contextEntries.markdown}, E'\n', '')) + 1)::int`,
      senderName: users.name,
      senderEmail: users.email,
    })
    .from(shares)
    .innerJoin(contextEntries, eq(contextEntries.id, shares.entryId))
    .innerJoin(users, eq(users.id, shares.senderId))
    .where(eq(shares.shareId, shareId))
    .limit(1);
  if (!row) return null;

  const isSender = row.senderId === viewer.id;
  const recipients = await db
    .select({
      id: shareRecipients.id,
      email: shareRecipients.email,
      name: users.name,
      firstFetchedAt: shareRecipients.firstFetchedAt,
      notifiedAt: shareRecipients.notifiedAt,
    })
    .from(shareRecipients)
    .leftJoin(users, eq(users.id, shareRecipients.userId))
    .where(
      isSender
        ? eq(shareRecipients.sharePk, row.sharePk)
        : and(eq(shareRecipients.sharePk, row.sharePk), recipientIsViewer(viewer)),
    );
  if (!isSender && recipients.length === 0) return null;
  for (const r of recipients) r.name = nameOnceFetched(r);

  const audit = isSender
    ? await db
        .select({
          action: auditEvents.action,
          actorName: users.name,
          at: auditEvents.createdAt,
          metadata: auditEvents.metadata,
        })
        .from(auditEvents)
        .leftJoin(users, eq(users.id, auditEvents.actorId))
        .where(eq(auditEvents.sharePk, row.sharePk))
        .orderBy(desc(auditEvents.createdAt))
        .limit(200)
    : [];

  return {
    sharePk: row.sharePk,
    shareId: row.shareId,
    role: isSender ? 'sender' : 'recipient',
    title: row.title,
    type: row.type,
    tags: row.tags,
    sourceTool: row.sourceTool,
    sender: { name: row.senderName, email: row.senderEmail },
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    recipients,
    audit: audit.map((a) => ({
      action: a.action,
      actorName: a.actorName,
      at: a.at,
      details: auditDetails(a.action, a.metadata),
    })),
    size: { bytes: row.sizeBytes, lines: row.sizeLines },
  };
}

export type ExpiryChangeResult =
  | { ok: true; expiresAt: Date }
  | { ok: false; reason: 'not_found' | 'not_live' }
  | { ok: false; reason: 'invalid'; message: string };

/**
 * Sender only, live shares only: a revoked or expired share stays that way. The new date must be
 * in the future and at most 365 days after the share was created (resolveExpiry); the database
 * check enforces the cap too.
 */
export async function changeShareExpiry(
  db: Database,
  senderId: string,
  shareId: string,
  requested: Date,
  now = new Date(),
): Promise<ExpiryChangeResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: shares.id,
        createdAt: shares.createdAt,
        revokedAt: shares.revokedAt,
        expiresAt: shares.expiresAt,
      })
      .from(shares)
      .where(and(eq(shares.shareId, shareId), eq(shares.senderId, senderId)))
      .limit(1)
      .for('update');
    if (!row) return { ok: false, reason: 'not_found' } as const;
    if (row.revokedAt || row.expiresAt.getTime() <= now.getTime()) {
      return { ok: false, reason: 'not_live' } as const;
    }
    let expiresAt: Date;
    try {
      expiresAt = resolveExpiry(row.createdAt, requested);
    } catch (err) {
      if (err instanceof ExpiryError) return { ok: false, reason: 'invalid', message: err.message };
      throw err;
    }
    if (expiresAt.getTime() <= now.getTime()) {
      return { ok: false, reason: 'invalid', message: 'Expiry must be in the future.' } as const;
    }
    await tx.update(shares).set({ expiresAt }).where(eq(shares.id, row.id));
    await tx.insert(auditEvents).values({
      actorId: senderId,
      sharePk: row.id,
      action: 'share.expiry_changed',
      metadata: { shareId, expiresAt: expiresAt.toISOString() },
    });
    return { ok: true, expiresAt } as const;
  });
}
