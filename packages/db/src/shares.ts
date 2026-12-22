/** Share creation. Read paths (get, list, revoke) live with their tools and keep the same scoping. */
import { eq, inArray, sql } from 'drizzle-orm';
import { newShareId } from '@context-bridge/shared';
import { auditEvents, contextEntries, shareRecipients, shares, users } from '../schema';
import type { Database } from './client';

export interface NewShareInput {
  senderId: string;
  entry: {
    type: string;
    title: string;
    markdown: string;
    tags: string[];
    sourceTool: string | null;
  };
  /** Lower-cased, de-duplicated recipient emails. */
  recipients: string[];
  createdAt: Date;
  expiresAt: Date;
}

export interface CreatedShare {
  sharePk: string;
  entryId: string;
  shareId: string;
  createdAt: Date;
  expiresAt: Date;
  recipients: { id: string; email: string; userId: string | null }[];
}

const MAX_ID_ATTEMPTS = 5;

function isUniqueViolation(err: unknown, constraint: string): boolean {
  const e = (err as { cause?: unknown })?.cause ?? err;
  const pg = e as { code?: string; constraint?: string };
  return pg?.code === '23505' && pg.constraint === constraint;
}

/**
 * Store the entry, the share and its recipients in one transaction and record `share.created`.
 * Recipients who already have an account are linked by user id; everyone else is matched by
 * their verified Google email when they sign in.
 */
export async function createShare(db: Database, input: NewShareInput): Promise<CreatedShare> {
  for (let attempt = 1; ; attempt++) {
    const shareId = newShareId();
    try {
      return await db.transaction(async (tx) => {
        const [entry] = await tx
          .insert(contextEntries)
          .values({ authorId: input.senderId, ...input.entry, createdAt: input.createdAt })
          .returning({ id: contextEntries.id });

        const [share] = await tx
          .insert(shares)
          .values({
            shareId,
            entryId: entry!.id,
            senderId: input.senderId,
            createdAt: input.createdAt,
            expiresAt: input.expiresAt,
          })
          .returning({ id: shares.id });

        const known = await tx
          .select({ id: users.id, email: users.email })
          .from(users)
          .where(inArray(sql`lower(${users.email})`, input.recipients));
        const userByEmail = new Map(known.map((u) => [u.email.toLowerCase(), u.id]));

        const recipients = await tx
          .insert(shareRecipients)
          .values(
            input.recipients.map((email) => ({
              sharePk: share!.id,
              email,
              userId: userByEmail.get(email) ?? null,
            })),
          )
          .returning({
            id: shareRecipients.id,
            email: shareRecipients.email,
            userId: shareRecipients.userId,
          });

        await tx.insert(auditEvents).values({
          actorId: input.senderId,
          sharePk: share!.id,
          action: 'share.created',
          metadata: {
            shareId,
            recipients: recipients.length,
            ...(input.entry.sourceTool ? { client: input.entry.sourceTool.slice(0, 80) } : {}),
          },
        });

        return {
          sharePk: share!.id,
          entryId: entry!.id,
          shareId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          recipients,
        };
      });
    } catch (err) {
      if (attempt < MAX_ID_ATTEMPTS && isUniqueViolation(err, 'shares_share_id_idx')) continue;
      throw err;
    }
  }
}

/** Record that the notice email went out to these recipients. */
export async function markRecipientsNotified(
  db: Database,
  recipientIds: string[],
  at = new Date(),
) {
  if (recipientIds.length === 0) return;
  await db
    .update(shareRecipients)
    .set({ notifiedAt: at })
    .where(inArray(shareRecipients.id, recipientIds));
}

export async function getUserProfile(db: Database, userId: string) {
  const [u] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u ?? null;
}
