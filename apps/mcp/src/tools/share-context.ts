import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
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

/** How long a draft can be confirmed, and how long its send-once guard lives. */
const DRAFT_TTL_SECONDS = 86_400;

/** Per-process key for development and tests, when DRAFT_SECRET is unset. */
const processDraftSecret = randomBytes(32).toString('hex');

/**
 * A draftId binds a confirmed send to a server-issued draft of exactly the same content for the
 * same user: `<expiry, base36 seconds>-<nonce>-<HMAC-SHA256 hex>`. Stateless, so any instance can
 * check it; the nonce makes two drafts of the same content separate drafts.
 */
function draftSignature(
  secret: string,
  userId: string,
  expires: number,
  nonce: string,
  input: ShareContextInput,
  sourceTool: string | null,
): string {
  const canonical = JSON.stringify([
    'context-bridge/share-draft/v1',
    userId,
    expires,
    nonce,
    input.title,
    input.type,
    input.tags,
    sourceTool,
    input.markdown,
    [...normalizeRecipients(input.recipients)].sort(),
    input.expiresAt ?? null,
  ]);
  return createHmac('sha256', secret).update(canonical).digest('hex');
}

export function issueDraftId(
  secret: string,
  userId: string,
  input: ShareContextInput,
  sourceTool: string | null,
  now: Date,
): string {
  const expires = Math.floor(now.getTime() / 1000) + DRAFT_TTL_SECONDS;
  const nonce = randomBytes(8).toString('hex');
  return `${expires.toString(36)}-${nonce}-${draftSignature(secret, userId, expires, nonce, input, sourceTool)}`;
}

export function verifyDraftId(
  secret: string,
  userId: string,
  input: ShareContextInput,
  sourceTool: string | null,
  now: Date,
): 'ok' | 'expired' | 'mismatch' {
  const [exp, nonce, sig] = (input.draftId ?? '').split('-');
  const expires = parseInt(exp ?? '', 36);
  if (!nonce || !sig || !Number.isSafeInteger(expires)) return 'mismatch';
  const want = Buffer.from(
    draftSignature(secret, userId, expires, nonce, input, sourceTool),
    'hex',
  );
  const got = Buffer.from(sig, 'hex');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return 'mismatch';
  return expires * 1000 > now.getTime() ? 'ok' : 'expired';
}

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

  const secret = deps.draftSecret ?? processDraftSecret;
  const sourceTool = input.sourceTool ?? caller.clientName;
  if (input.confirmed !== true) {
    return draftResult(
      input,
      sourceTool,
      expiresAt,
      issueDraftId(secret, caller.userId, input, sourceTool, now),
    );
  }

  // Every send follows a draft the server issued for exactly these arguments, so a model can
  // neither skip the review nor change the recipients, content or expiry after it.
  const check = input.draftId
    ? verifyDraftId(secret, caller.userId, input, sourceTool, now)
    : 'missing';
  if (check !== 'ok') {
    log.warn('share.draft_refused', { reason: check });
    return textResult(
      check === 'missing'
        ? 'Not sent. Call share_context without confirmed first, show the user the draft, and confirm with its draftId.'
        : check === 'expired'
          ? 'Not sent. This draft has expired. Call share_context without confirmed to make a new draft for the user to review.'
          : 'Not sent. These arguments differ from the draft the user reviewed. Make a new draft (call without confirmed) and show it to the user.',
      true,
      { state: 'draft_refused', reason: check },
    );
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

  // A draft is sent at most once, whether Send was pressed on the card or the user said yes in chat.
  if (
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
  sourceTool: string | null,
  expiresAt: Date,
  draftId: string,
): CallToolResult {
  const recipients = normalizeRecipients(input.recipients);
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
    'The draftId only works with exactly these arguments. If the user changes anything, call share_context without confirmed to make a new draft.',
    'If a review card is showing, the user can press Send or Cancel on it instead; do not send on their behalf.',
  ].join('\n');
  return textResult(text, false, {
    state: 'draft',
    draftId,
    title: input.title,
    type: input.type,
    tags: input.tags,
    sourceTool,
    markdown: input.markdown,
    recipients,
    expiresAt: expiresAt.toISOString(),
    defaultExpiry: !input.expiresAt,
  });
}
