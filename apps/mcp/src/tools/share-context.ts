import { randomBytes } from 'node:crypto';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createShare, getUserProfile, markRecipientsNotified } from '@context-bridge/db';
import { shareNotice } from '@context-bridge/mail';
import { ExpiryError, log, resolveExpiry, type ShareContextInput } from '@context-bridge/shared';
import type { ToolDeps } from './deps';

/** Per sender. Generous for people, tight enough to stop a runaway AI loop or a spammer. */
export const SHARE_LIMITS = {
  sharesPerHour: 30,
  recipientsPerDay: 200,
} as const;

const MAIL_CONCURRENCY = 5;

/** A draft can be sent once; its guard key lives this long. */
const DRAFT_TTL_SECONDS = 86_400;

/** The dashboard page for one sent share ("Manage in context-bridge", Figma 2.2). */
export const sentSharePath = (shareId: string) => `/sent/${shareId}`;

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
  const now = deps.now?.() ?? new Date();

  let expiresAt: Date;
  try {
    expiresAt = resolveExpiry(now, input.expiresAt ? new Date(input.expiresAt) : undefined);
  } catch (err) {
    if (err instanceof ExpiryError) return textResult(`Not sent. ${err.message}`, true);
    throw err;
  }

  if (input.confirmed !== true) return draftResult(input, caller, expiresAt);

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

  // A draft is sent at most once, whether Send was pressed on the card or the user said yes in chat.
  if (
    input.draftId &&
    !(await deps.rateLimiter.consume(`draft:${caller.userId}:${input.draftId}`, {
      limit: 1,
      windowSeconds: DRAFT_TTL_SECONDS,
    }))
  ) {
    return textResult(
      'Not sent again: this draft was already sent. Call list_shares with direction "sent" to see it.',
      true,
      { state: 'already_sent' },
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
    state: 'sent',
    shareId: share.shareId,
    title: input.title,
    type: input.type,
    tags: input.tags,
    sourceTool: input.sourceTool ?? caller.clientName,
    expiresAt: expiresAt.toISOString(),
    manageUrl: `${deps.appUrl.replace(/\/+$/, '')}${sentSharePath(share.shareId)}`,
    recipients: share.recipients.map((r) => ({
      email: r.email,
      notified: !failed.includes(r.email),
    })),
  });
}

/**
 * The review step (Figma 2.1 and 2.1a). Nothing is stored or sent. Clients with MCP Apps render
 * the review card from `structuredContent`; the card's Send calls share_context again with
 * confirmed: true and the draftId. Everywhere else the text asks the AI to show the draft and get
 * an explicit yes.
 */
function draftResult(
  input: ShareContextInput,
  caller: { clientName: string | null },
  expiresAt: Date,
): CallToolResult {
  const recipients = normalizeRecipients(input.recipients);
  const draftId = randomBytes(12).toString('hex');
  const expires = expiresAt.toISOString().slice(0, 10);
  const text = [
    'Draft ready. Nothing has been sent.',
    'Show the user exactly what will be shared, then ask them to reply "yes" to send or to say what to change:',
    `- Title: ${JSON.stringify(input.title)}`,
    `- Recipients: ${recipients.join(', ')}`,
    `- Expires: ${expires}${input.expiresAt ? '' : ' (30 days, the default; any date up to 1 year)'}`,
    '- The full markdown you drafted.',
    'Recipients get an email notice with the sender, title and share ID, never the content.',
    `Only after an explicit yes, call share_context again with the same arguments, confirmed: true and draftId "${draftId}".`,
    'If the user changes anything, call share_context without confirmed to make a new draft.',
    'If a review card is showing, the user can press Send or Cancel on it instead; do not send on their behalf.',
  ].join('\n');
  return textResult(text, false, {
    state: 'draft',
    draftId,
    title: input.title,
    type: input.type,
    tags: input.tags,
    sourceTool: input.sourceTool ?? caller.clientName,
    markdown: input.markdown,
    recipients,
    expiresAt: expiresAt.toISOString(),
    defaultExpiry: !input.expiresAt,
  });
}
