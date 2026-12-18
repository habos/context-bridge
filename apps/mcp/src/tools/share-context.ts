import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  createShare,
  getUserProfile,
  markRecipientsNotified,
  setEntryEmbedding,
} from '@context-bridge/db';
import { entryText, tryEmbed } from '../embeddings';
import { shareNotice } from '@context-bridge/mail';
import { ExpiryError, log, resolveExpiry, type ShareContextInput } from '@context-bridge/shared';
import type { ToolDeps } from './deps';

/** Per sender. Generous for people, tight enough to stop a runaway AI loop or a spammer. */
export const SHARE_LIMITS = {
  sharesPerHour: 30,
  recipientsPerDay: 200,
} as const;

const MAIL_CONCURRENCY = 5;

function textResult(
  text: string,
  isError = false,
  structured?: Record<string, unknown>,
): CallToolResult {
  return {
    ...(isError ? { isError: true } : {}),
    content: [{ type: 'text', text }],
    ...(structured ? { structuredContent: structured } : {}),
  };
}

/** Lower-case, trim and de-duplicate, keeping the order the user gave. */
export function normalizeRecipients(emails: string[]): string[] {
  return [...new Set(emails.map((e) => e.trim().toLowerCase()))];
}

export async function shareContext(
  deps: ToolDeps,
  caller: { userId: string; clientName: string | null },
  input: ShareContextInput,
): Promise<CallToolResult> {
  // The schema already requires confirmed: true; this keeps the rule if the schema ever changes.
  if (input.confirmed !== true) {
    return textResult(
      'Not sent. Show the user the drafted markdown, the recipients and the expiry, and call again with confirmed: true only after they say yes.',
      true,
    );
  }
  const now = deps.now?.() ?? new Date();

  let expiresAt: Date;
  try {
    expiresAt = resolveExpiry(now, input.expiresAt ? new Date(input.expiresAt) : undefined);
  } catch (err) {
    if (err instanceof ExpiryError) return textResult(`Not sent. ${err.message}`, true);
    throw err;
  }

  const sender = await getUserProfile(deps.db, caller.userId);
  if (!sender) return textResult('Not sent. Your context-bridge account could not be found.', true);
  const recipients = normalizeRecipients(input.recipients);

  const okShares = await deps.rateLimiter.consume(`share:${caller.userId}:hour`, {
    limit: SHARE_LIMITS.sharesPerHour,
    windowSeconds: 3600,
  });
  const okRecipients =
    okShares &&
    (await deps.rateLimiter.consume(`share_recipients:${caller.userId}:day`, {
      limit: SHARE_LIMITS.recipientsPerDay,
      windowSeconds: 86_400,
      cost: recipients.length,
    }));
  if (!okShares || !okRecipients) {
    log.warn('share.rate_limited', { userId: caller.userId });
    return textResult(
      `Not sent. You have reached the sharing limit (${SHARE_LIMITS.sharesPerHour} shares an hour, ${SHARE_LIMITS.recipientsPerDay} recipients a day). Try again later.`,
      true,
    );
  }

  const share = await createShare(deps.db, {
    senderId: caller.userId,
    entry: {
      type: input.type,
      title: input.title,
      markdown: input.markdown,
      tags: input.tags,
      sourceTool: input.sourceTool ?? caller.clientName,
    },
    recipients,
    createdAt: now,
    expiresAt,
  });

  // Embeddings on save, for find_shared_context. A failure only means full-text search for this one.
  const embedding = await tryEmbed(
    deps.embeddings ?? null,
    entryText(input.title, input.markdown),
    'document',
  );
  if (embedding) await setEntryEmbedding(deps.db, share.entryId, embedding);

  // Notify after the share is committed: a mail failure never loses the share, and the sender
  // can pass on the share ID by hand.
  const notified: string[] = [];
  const failed: string[] = [];
  const queue = [...share.recipients];
  await Promise.all(
    Array.from({ length: Math.min(MAIL_CONCURRENCY, queue.length) }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        try {
          await deps.mailer.send(
            shareNotice({
              to: r.email,
              senderName: sender.name,
              senderEmail: sender.email,
              title: input.title,
              shareId: share.shareId,
              expiresAt,
              appUrl: deps.appUrl.replace(/\/+$/, ''),
              invite: r.userId === null,
            }),
          );
          notified.push(r.id);
        } catch (err) {
          failed.push(r.email);
          log.error('share.notify_failed', {
            shareId: share.shareId,
            error: err instanceof Error ? err.name : 'unknown',
          });
        }
      }
    }),
  );
  await markRecipientsNotified(deps.db, notified, new Date());
  log.info('share.created', {
    shareId: share.shareId,
    recipients: recipients.length,
    notified: notified.length,
  });

  const expires = expiresAt.toISOString().slice(0, 10);
  const lines = [
    `Shared "${input.title}" with ${recipients.join(', ')}.`,
    `Share ID: ${share.shareId}. It expires on ${expires} unless you revoke it sooner.`,
    failed.length
      ? `The email notice could not be sent to ${failed.join(', ')}; give them the share ID yourself.`
      : 'Each recipient got an email notice with the share ID (never the content).',
  ];
  return textResult(lines.join('\n'), false, {
    shareId: share.shareId,
    expiresAt: expiresAt.toISOString(),
    recipients: share.recipients.map((r) => ({
      email: r.email,
      notified: !failed.includes(r.email),
    })),
  });
}
