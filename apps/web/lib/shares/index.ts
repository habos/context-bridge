/**
 * Route handlers behind the dashboard share screens (issue #10, Figma 4.1 to 4.3).
 * Framework-free: each takes a Request plus injected deps, so integration tests call them directly.
 *
 * Rules (CLAUDE.md hard rules, docs/requirements.md):
 * - Every call needs a signed-in user, and every query is scoped to that user.
 * - Lists and detail carry metadata only. Content leaves only through the recipient download.
 * - Every refusal of a share the viewer cannot see answers the same 404, whatever the reason.
 * - Changes (expiry, revoke) need a same-origin request, so another site cannot make them.
 */
import {
  changeShareExpiry,
  getReadableShare,
  getShareDetail,
  getViewer,
  InvalidCursorError,
  listShares,
  recordRecipientFetch,
  revokeShareAsSender,
  type Database,
} from '@context-bridge/db';
import {
  log,
  normalizeShareId,
  primaryStatus,
  SORT_OPTIONS,
  STATUS_FILTERS,
} from '@context-bridge/shared';
import { z } from 'zod';

export interface ShareRouteDeps {
  db: Database;
  /** Public URL of the web app; changes must come from this origin. */
  appUrl: string;
  /** The signed-in user's id from the session cookie, or null. */
  getUserId(req: Request): Promise<string | null>;
  now?: () => Date;
}

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...NO_STORE },
  });
}

function problem(status: number, code: string, message: string): Response {
  return json({ error: code, message }, status);
}

/** The one answer for any share the viewer cannot see, so none reveals that a share exists. */
export const SHARE_NOT_FOUND_MESSAGE = 'No share with that ID is available to you.';
const notFound = () => problem(404, 'not_found', SHARE_NOT_FOUND_MESSAGE);
const unauthenticated = () => problem(401, 'unauthenticated', 'Sign in to continue.');

function isSameOrigin(deps: ShareRouteDeps, req: Request): boolean {
  const origin = req.headers.get('origin');
  if (origin) return origin === new URL(deps.appUrl).origin;
  return req.headers.get('sec-fetch-site') === 'same-origin';
}

const now = (deps: ShareRouteDeps) => deps.now?.() ?? new Date();

async function signedInViewer(deps: ShareRouteDeps, req: Request) {
  const userId = await deps.getUserId(req);
  if (!userId) return null;
  return getViewer(deps.db, userId);
}

// ---------------------------------------------------------------------------
// GET /api/shares?direction=sent|received&status=&sort=&cursor=&limit=
// ---------------------------------------------------------------------------

const listQuery = z.object({
  direction: z.enum(['received', 'sent']).default('received'),
  status: z.enum(STATUS_FILTERS).default('all'),
  sort: z.enum(SORT_OPTIONS).default('newest'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  /** Title search. Metadata only; never logged. */
  q: z.string().trim().max(100).optional(),
});

export async function handleListShares(deps: ShareRouteDeps, req: Request): Promise<Response> {
  const viewer = await signedInViewer(deps, req);
  if (!viewer) return unauthenticated();
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = listQuery.safeParse(params);
  if (!parsed.success) return problem(400, 'invalid_request', 'Invalid list parameters.');
  try {
    const list = await listShares(deps.db, viewer, parsed.data, now(deps));
    const items = list.items.map((i) =>
      parsed.data.direction === 'received'
        ? { ...i, recipients: undefined, fetchedAt: i.recipients[0]?.fetchedAt ?? null }
        : { ...i, sender: undefined },
    );
    return json({ ...list, items });
  } catch (err) {
    if (err instanceof InvalidCursorError) {
      return problem(400, 'invalid_cursor', 'That cursor is not valid. Load the list again.');
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// GET /api/shares/:shareId (metadata, any status) and PATCH (change expiry)
// ---------------------------------------------------------------------------

export async function handleShareDetail(
  deps: ShareRouteDeps,
  req: Request,
  rawShareId: string,
): Promise<Response> {
  const viewer = await signedInViewer(deps, req);
  if (!viewer) return unauthenticated();
  const shareId = normalizeShareId(rawShareId);
  const detail = shareId ? await getShareDetail(deps.db, viewer, shareId) : null;
  if (!detail) return notFound();
  const t = now(deps);
  const fetched = detail.recipients.some((r) => r.firstFetchedAt !== null);
  const live = detail.revokedAt === null && detail.expiresAt.getTime() > t.getTime();
  return json({
    shareId: detail.shareId,
    role: detail.role,
    title: detail.title,
    type: detail.type,
    tags: detail.tags,
    sourceTool: detail.sourceTool,
    sender: detail.sender,
    status: primaryStatus(
      {
        createdAt: detail.createdAt,
        expiresAt: detail.expiresAt,
        revokedAt: detail.revokedAt,
        fetched,
      },
      t,
    ),
    fetched,
    sharedAt: detail.createdAt.toISOString(),
    expiresAt: detail.expiresAt.toISOString(),
    revokedAt: detail.revokedAt?.toISOString() ?? null,
    recipients: detail.recipients.map((r) => ({
      email: r.email,
      name: r.name,
      fetchedAt: r.firstFetchedAt?.toISOString() ?? null,
      notifiedAt: r.notifiedAt?.toISOString() ?? null,
    })),
    // A recipient sees the size next to Download only while the share is live.
    ...(detail.role === 'sender' || live ? { size: detail.size } : {}),
    ...(detail.role === 'sender'
      ? {
          audit: detail.audit.map((a) => ({
            action: a.action,
            actorName: a.actorName,
            at: a.at.toISOString(),
            details: a.details,
          })),
        }
      : {}),
  });
}

const expiryBody = z.object({ expiresAt: z.iso.datetime({ offset: true }) });

export async function handleChangeExpiry(
  deps: ShareRouteDeps,
  req: Request,
  rawShareId: string,
): Promise<Response> {
  if (!isSameOrigin(deps, req)) return problem(403, 'forbidden', 'Cross-site request refused.');
  const userId = await deps.getUserId(req);
  if (!userId) return unauthenticated();
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return problem(415, 'unsupported_media_type', 'Send a JSON body.');
  }
  const text = await req.text();
  let body: unknown;
  try {
    body = text.length <= 1024 ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  const parsed = expiryBody.safeParse(body);
  if (!parsed.success) {
    return problem(400, 'invalid_request', 'Send { "expiresAt": "<ISO 8601 date and time>" }.');
  }
  const shareId = normalizeShareId(rawShareId);
  if (!shareId) return notFound();
  const outcome = await changeShareExpiry(
    deps.db,
    userId,
    shareId,
    new Date(parsed.data.expiresAt),
    now(deps),
  );
  if (outcome.ok) {
    log.info('share.expiry_changed', { shareId });
    return json({ shareId, expiresAt: outcome.expiresAt.toISOString() });
  }
  if ('message' in outcome) return problem(400, 'invalid_expiry', outcome.message);
  if (outcome.reason === 'not_live') {
    return problem(409, 'not_live', 'A revoked or expired share cannot get a new expiry.');
  }
  return notFound();
}

// ---------------------------------------------------------------------------
// POST /api/shares/:shareId/revoke
// ---------------------------------------------------------------------------

export async function handleRevokeShare(
  deps: ShareRouteDeps,
  req: Request,
  rawShareId: string,
): Promise<Response> {
  if (!isSameOrigin(deps, req)) return problem(403, 'forbidden', 'Cross-site request refused.');
  const userId = await deps.getUserId(req);
  if (!userId) return unauthenticated();
  const shareId = normalizeShareId(rawShareId);
  const outcome = shareId
    ? await revokeShareAsSender(deps.db, userId, shareId, now(deps))
    : 'not_found';
  if (outcome === 'not_found') return notFound();
  log.info('share.revoked', { shareId: shareId! });
  return json({ shareId, revoked: true, alreadyRevoked: outcome === 'already_revoked' });
}

// ---------------------------------------------------------------------------
// GET /api/shares/:shareId/download (recipient only, live only; counts as fetched)
// ---------------------------------------------------------------------------

/** ASCII-only file name from the share ID, so no header injection and no title in logs. */
function downloadName(shareId: string): string {
  return `context-bridge-${shareId}.md`;
}

export async function handleDownload(
  deps: ShareRouteDeps,
  req: Request,
  rawShareId: string,
): Promise<Response> {
  // A GET with a side effect (it counts as fetched). Lax cookies ride along on top-level
  // cross-site navigations, so refuse those with the usual 404 before touching anything.
  if (req.headers.get('sec-fetch-site') === 'cross-site') return notFound();
  const viewer = await signedInViewer(deps, req);
  if (!viewer) return unauthenticated();
  const shareId = normalizeShareId(rawShareId);
  const t = now(deps);
  const share = shareId ? await getReadableShare(deps.db, viewer, shareId, t) : null;
  // Download is for received shares (Figma 4.3); the sender's own copy is not offered here.
  if (!share || share.role !== 'recipient' || !share.recipientId) return notFound();

  await recordRecipientFetch(
    deps.db,
    {
      recipientId: share.recipientId,
      sharePk: share.sharePk,
      viewerId: viewer.id,
      via: 'share.downloaded',
    },
    t,
  );
  log.info('share.downloaded', { shareId: share.shareId });
  return new Response(share.entry.markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${downloadName(share.shareId)}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      ...NO_STORE,
      'Cache-Control': 'no-store, private',
    },
  });
}
