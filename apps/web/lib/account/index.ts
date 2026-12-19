/**
 * Route handlers behind Connected AI tools and Account settings (issue #11, Figma 4.3 and 4.4).
 * Framework-free: each takes a Request plus injected deps, so integration tests call them directly.
 *
 * - Every call needs a signed-in user and touches only that user's rows.
 * - Changes need a same-origin request. The export is a GET with a side effect (live received
 *   shares count as fetched), so a cross-site navigation is refused too.
 * - Logs carry ids and counts only, never titles, emails or content.
 */
import { strToU8, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import {
  changeGrantScopes,
  deleteAccount,
  disconnectTool,
  exportAccount,
  getViewer,
  listConnectedTools,
  type Database,
  type ExportedShare,
  type RateLimiter,
} from '@context-bridge/db';
import { log, primaryStatus, SCOPES } from '@context-bridge/shared';

export interface AccountRouteDeps {
  db: Database;
  rateLimiter: RateLimiter;
  /** Public URL of the web app; changes must come from this origin. */
  appUrl: string;
  /** The signed-in user's id from the session cookie, or null. */
  getUserId(req: Request): Promise<string | null>;
  now?: () => Date;
}

/** Instant zip exports per user per hour. Each one reads every share the user can see. */
export const EXPORT_LIMIT = { limit: 5, windowSeconds: 3600 } as const;

const NO_STORE = { 'Cache-Control': 'no-store, private', Pragma: 'no-cache' } as const;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...NO_STORE, ...headers },
  });
}

function problem(status: number, code: string, message: string): Response {
  return json({ error: code, message }, status);
}

const unauthenticated = () => problem(401, 'unauthenticated', 'Sign in to continue.');
const crossSite = () => problem(403, 'forbidden', 'Cross-site request refused.');
const toolNotFound = () => problem(404, 'not_found', 'No connected tool with that ID.');

function isSameOrigin(deps: AccountRouteDeps, req: Request): boolean {
  const origin = req.headers.get('origin');
  if (origin) return origin === new URL(deps.appUrl).origin;
  return req.headers.get('sec-fetch-site') === 'same-origin';
}

const now = (deps: AccountRouteDeps) => deps.now?.() ?? new Date();

async function readJson(req: Request, maxBytes = 1024): Promise<unknown> {
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return undefined;
  }
  const text = await req.text();
  if (text.length > maxBytes) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// GET /api/account/tools, PATCH and DELETE /api/account/tools/:grantId
// ---------------------------------------------------------------------------

export async function handleListTools(deps: AccountRouteDeps, req: Request): Promise<Response> {
  const userId = await deps.getUserId(req);
  if (!userId) return unauthenticated();
  const tools = await listConnectedTools(deps.db, userId);
  return json({
    tools: tools.map((t) => ({
      grantId: t.grantId,
      clientId: t.clientId,
      name: t.clientName,
      scopes: t.scopes,
      connectedAt: t.connectedAt.toISOString(),
      lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
    })),
  });
}

const grantIdSchema = z.uuid();
const scopesBody = z.object({
  scopes: z
    .array(z.enum(SCOPES))
    .min(1)
    .max(SCOPES.length)
    .transform((s) => SCOPES.filter((x) => s.includes(x))),
});

export async function handleChangeScopes(
  deps: AccountRouteDeps,
  req: Request,
  rawGrantId: string,
): Promise<Response> {
  if (!isSameOrigin(deps, req)) return crossSite();
  const userId = await deps.getUserId(req);
  if (!userId) return unauthenticated();
  const parsed = scopesBody.safeParse(await readJson(req));
  if (!parsed.success) {
    return problem(
      400,
      'invalid_request',
      `Send { "scopes": [...] } with at least one of ${SCOPES.join(', ')}. To remove every permission, disconnect the tool.`,
    );
  }
  const grantId = grantIdSchema.safeParse(rawGrantId);
  if (!grantId.success) return toolNotFound();
  const ok = await changeGrantScopes(deps.db, userId, grantId.data, parsed.data.scopes);
  if (!ok) return toolNotFound();
  log.info('grant.scopes_changed', { grantId: grantId.data });
  return json({ grantId: grantId.data, scopes: parsed.data.scopes });
}

export async function handleDisconnectTool(
  deps: AccountRouteDeps,
  req: Request,
  rawGrantId: string,
): Promise<Response> {
  if (!isSameOrigin(deps, req)) return crossSite();
  const userId = await deps.getUserId(req);
  if (!userId) return unauthenticated();
  const grantId = grantIdSchema.safeParse(rawGrantId);
  if (!grantId.success) return toolNotFound();
  const ok = await disconnectTool(deps.db, userId, grantId.data, now(deps));
  if (!ok) return toolNotFound();
  log.info('grant.revoked', { grantId: grantId.data });
  return json({ grantId: grantId.data, disconnected: true });
}

// ---------------------------------------------------------------------------
// GET /api/account/export (instant zip)
// ---------------------------------------------------------------------------

function shareJson(s: ExportedShare, direction: 'sent' | 'received', at: Date) {
  const fetched = s.recipients.some((r) => r.fetchedAt !== null);
  return {
    shareId: s.shareId,
    direction,
    title: s.title,
    type: s.type,
    tags: s.tags,
    sourceTool: s.sourceTool,
    status: primaryStatus(
      { createdAt: s.sharedAt, expiresAt: s.expiresAt, revokedAt: s.revokedAt, fetched },
      at,
    ),
    sharedAt: s.sharedAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
    revokedAt: s.revokedAt?.toISOString() ?? null,
    sender: s.sender,
    recipients: s.recipients.map((r) => ({
      email: r.email,
      fetchedAt: r.fetchedAt?.toISOString() ?? null,
    })),
    contentIncluded: s.markdown !== null,
    ...(s.markdown === null
      ? { contentNote: 'Not included: the share was revoked or has expired.' }
      : { file: `${s.shareId}.md` }),
  };
}

export function buildExportZip(
  data: NonNullable<Awaited<ReturnType<typeof exportAccount>>>,
  at: Date,
): Uint8Array {
  const files: Zippable = {};
  const index = { sent: [] as unknown[], received: [] as unknown[] };
  for (const [direction, list] of [
    ['sent', data.sent],
    ['received', data.received],
  ] as const) {
    const folder: Zippable = {};
    for (const s of list) {
      const meta = shareJson(s, direction, at);
      index[direction].push(meta);
      folder[`${s.shareId}.json`] = strToU8(JSON.stringify(meta, null, 2));
      if (s.markdown !== null) folder[`${s.shareId}.md`] = strToU8(s.markdown);
    }
    files[direction] = folder;
  }
  files['account.json'] = strToU8(
    JSON.stringify(
      {
        exportedAt: at.toISOString(),
        user: {
          name: data.user.name,
          email: data.user.email,
          createdAt: data.user.createdAt.toISOString(),
        },
        counts: { sent: data.sent.length, received: data.received.length },
        shares: index,
      },
      null,
      2,
    ),
  );
  files['README.txt'] = strToU8(
    [
      'context-bridge export',
      '',
      'account.json   your account and an index of every share',
      'sent/          shares you sent: <share ID>.json has the details, <share ID>.md the content',
      'received/      shares sent to you, in the same layout',
      'Content is included only for shares that are still live (not revoked or expired).',
      '',
    ].join('\n'),
  );
  // Fixed mtime keeps the archive free of server clock details beyond exportedAt.
  return zipSync({ 'context-bridge-export': files }, { level: 6, mtime: at });
}

export async function handleExport(deps: AccountRouteDeps, req: Request): Promise<Response> {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return crossSite();
  const userId = await deps.getUserId(req);
  if (!userId) return unauthenticated();
  const viewer = await getViewer(deps.db, userId);
  if (!viewer) return unauthenticated();
  if (!(await deps.rateLimiter.consume(`export:${userId}:hour`, EXPORT_LIMIT))) {
    return problem(429, 'rate_limited', 'You can export up to 5 times an hour. Try again later.');
  }
  const at = now(deps);
  const data = await exportAccount(deps.db, viewer, at);
  if (!data) return unauthenticated();
  const zip = buildExportZip(data, at);
  log.info('account.exported', { sent: data.sent.length, received: data.received.length });
  return new Response(zip as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="context-bridge-export-${at.toISOString().slice(0, 10)}.zip"`,
      'Content-Length': String(zip.byteLength),
      'X-Content-Type-Options': 'nosniff',
      ...NO_STORE,
    },
  });
}

// ---------------------------------------------------------------------------
// DELETE /api/account  { "confirm": "DELETE" }
// ---------------------------------------------------------------------------

const deleteBody = z.object({ confirm: z.literal('DELETE') });

/** Better Auth session cookies, on http and https, cleared after deletion. */
const SESSION_COOKIES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
  'better-auth.session_data',
  '__Secure-better-auth.session_data',
];

export async function handleDeleteAccount(deps: AccountRouteDeps, req: Request): Promise<Response> {
  if (!isSameOrigin(deps, req)) return crossSite();
  const userId = await deps.getUserId(req);
  if (!userId) return unauthenticated();
  const parsed = deleteBody.safeParse(await readJson(req));
  if (!parsed.success) {
    return problem(
      400,
      'confirmation_required',
      'Send { "confirm": "DELETE" } to delete your account.',
    );
  }
  const deleted = await deleteAccount(deps.db, userId);
  if (!deleted) return unauthenticated();
  log.info('account.deleted');
  const res = json({ deleted: true });
  for (const name of SESSION_COOKIES) {
    const secure = name.startsWith('__Secure-') ? '; Secure' : '';
    res.headers.append(
      'Set-Cookie',
      `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`,
    );
  }
  return res;
}
