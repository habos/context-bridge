/**
 * Connected AI tools and account settings routes (issue #11) against a real Postgres:
 * list grants, change scopes, disconnect, instant zip export, and account deletion.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { strFromU8, unzipSync } from 'fflate';
import { postgresRateLimiter, schema, verifyAccessToken, type Database } from '@context-bridge/db';
import {
  createEntry,
  createGrant,
  createShare,
  createTestDatabase,
  createUser,
  expiredShare,
  revokedShare,
  TEST_MCP_RESOURCE,
  type TestDatabase,
} from '@context-bridge/testing';
import { describeShareAccess } from '@context-bridge/testing/vitest';
import {
  handleChangeScopes,
  handleDeleteAccount,
  handleDisconnectTool,
  handleExport,
  handleListTools,
  type AccountRouteDeps,
} from '../lib/account';

const APP = 'https://app.test';

function depsFor(db: Database): AccountRouteDeps {
  return {
    db,
    appUrl: APP,
    rateLimiter: postgresRateLimiter(db),
    getUserId: async (req) => req.headers.get('x-test-user'),
  };
}

function req(
  method: string,
  path: string,
  userId: string | null,
  body?: unknown,
  extra: Record<string, string> = { origin: APP },
) {
  const headers: Record<string, string> = { ...extra };
  if (userId) headers['x-test-user'] = userId;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`${APP}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function exportFiles(deps: AccountRouteDeps, userId: string) {
  const res = await handleExport(deps, req('GET', '/api/account/export', userId, undefined, {}));
  expect(res.status).toBe(200);
  const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
  return Object.fromEntries(Object.entries(zip).map(([k, v]) => [k, strFromU8(v)]));
}

// The negative access suite on the export: content of a share appears only for its sender and
// recipients, and only while live.
describeShareAccess('account export', {
  read: async ({ db, user, shareId }) => {
    // Many reads per user here; the rate limit has its own test below.
    const files = await exportFiles(
      { ...depsFor(db), rateLimiter: { consume: async () => true } },
      user.id,
    );
    const md = Object.entries(files).find(([k]) => k.endsWith(`/${shareId}.md`));
    return md ? md[1] : null;
  },
});

let t: TestDatabase;
let deps: AccountRouteDeps;
beforeAll(async () => {
  t = await createTestDatabase();
  deps = depsFor(t.db);
});
afterAll(() => t.drop());

describe('connected tools', () => {
  it("lists only the user's live grants", async () => {
    const sam = await createUser(t.db);
    const other = await createUser(t.db);
    const claude = await createGrant(t.db, sam, { clientName: 'Claude', scopes: ['read'] });
    await createGrant(t.db, sam, { clientName: 'Old tool', grantRevokedAt: new Date() });
    await createGrant(t.db, other, { clientName: 'Not yours' });
    const res = await handleListTools(deps, req('GET', '/api/account/tools', sam.id));
    const body = await res.json();
    expect(body.tools).toEqual([
      expect.objectContaining({ grantId: claude.grant.id, name: 'Claude', scopes: ['read'] }),
    ]);
    expect((await handleListTools(deps, req('GET', '/x', null))).status).toBe(401);
  });

  it('changes scopes at once, in canonical order, and audits it', async () => {
    const sam = await createUser(t.db);
    const g = await createGrant(t.db, sam, { scopes: ['share', 'read', 'revoke'] });
    const res = await handleChangeScopes(
      deps,
      req('PATCH', `/api/account/tools/${g.grant.id}`, sam.id, { scopes: ['revoke', 'read'] }),
      g.grant.id,
    );
    expect(res.status).toBe(200);
    expect((await res.json()).scopes).toEqual(['read', 'revoke']);
    const verified = await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE);
    expect(verified?.scopes).toEqual(['read', 'revoke']);
    const audit = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.actorId, sam.id));
    expect(audit.map((a) => a.action)).toContain('grant.scopes_changed');
  });

  it('refuses empty or unknown scopes, other users, cross-site requests and bad IDs', async () => {
    const sam = await createUser(t.db);
    const other = await createUser(t.db);
    const g = await createGrant(t.db, sam);
    const path = `/api/account/tools/${g.grant.id}`;
    const call = (r: Request, id = g.grant.id) => handleChangeScopes(deps, r, id);
    expect((await call(req('PATCH', path, sam.id, { scopes: [] }))).status).toBe(400);
    expect((await call(req('PATCH', path, sam.id, { scopes: ['admin'] }))).status).toBe(400);
    expect((await call(req('PATCH', path, other.id, { scopes: ['read'] }))).status).toBe(404);
    expect(
      (
        await call(
          req('PATCH', path, sam.id, { scopes: ['read'] }, { origin: 'https://evil.test' }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await call(req('PATCH', path, sam.id, { scopes: ['read'] }), 'not-a-uuid')).status,
    ).toBe(404);
    const [row] = await t.db
      .select()
      .from(schema.oauthGrants)
      .where(eq(schema.oauthGrants.id, g.grant.id));
    expect(row!.scopes).toEqual(['share', 'read', 'revoke']);
  });

  it('disconnect revokes the grant and every token, and only for its owner', async () => {
    const sam = await createUser(t.db);
    const other = await createUser(t.db);
    const g = await createGrant(t.db, sam);
    const path = `/api/account/tools/${g.grant.id}`;
    expect(
      (await handleDisconnectTool(deps, req('DELETE', path, other.id), g.grant.id)).status,
    ).toBe(404);
    expect(await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE)).not.toBeNull();

    const res = await handleDisconnectTool(deps, req('DELETE', path, sam.id), g.grant.id);
    expect(res.status).toBe(200);
    expect(await verifyAccessToken(t.db, g.accessToken, TEST_MCP_RESOURCE)).toBeNull();
    const tokens = await t.db
      .select()
      .from(schema.oauthTokens)
      .where(eq(schema.oauthTokens.grantId, g.grant.id));
    expect(tokens.every((x) => x.revokedAt !== null)).toBe(true);
    const again = await handleDisconnectTool(deps, req('DELETE', path, sam.id), g.grant.id);
    expect(again.status).toBe(404);
  });
});

describe('export', () => {
  it('zips sent and received shares as markdown plus JSON, content only while live', async () => {
    const sam = await createUser(t.db, { name: 'Sam' });
    const alex = await createUser(t.db, { name: 'Alex' });
    const entry = await createEntry(t.db, sam, {
      title: 'Launch plan',
      markdown: '# Plan\n\nShip it.',
    });
    const live = await createShare(t.db, sam, { entry, recipients: [alex] });
    const gone = await revokedShare(t.db, sam, { recipients: [alex] });
    const received = await createShare(t.db, alex, { recipients: [sam] });
    const receivedExpired = await expiredShare(t.db, alex, { recipients: [sam] });

    const files = await exportFiles(deps, sam.id);
    const root = 'context-bridge-export/';
    expect(files[`${root}sent/${live.share.shareId}.md`]).toBe('# Plan\n\nShip it.');
    expect(files[`${root}sent/${gone.share.shareId}.md`]).toBeUndefined();
    expect(JSON.parse(files[`${root}sent/${gone.share.shareId}.json`]!)).toMatchObject({
      status: 'revoked',
      contentIncluded: false,
    });
    expect(files[`${root}received/${received.share.shareId}.md`]).toContain('Fake context');
    expect(files[`${root}received/${receivedExpired.share.shareId}.md`]).toBeUndefined();

    const account = JSON.parse(files[`${root}account.json`]!);
    expect(account.user.email).toBe(sam.email);
    expect(account.counts).toEqual({ sent: 2, received: 2 });
    const liveMeta = JSON.parse(files[`${root}sent/${live.share.shareId}.json`]!);
    expect(liveMeta.recipients).toEqual([{ email: alex.email, fetchedAt: null }]);

    // Exporting a live received share counts as fetching it; an expired one does not.
    const rows = await t.db
      .select({ pk: schema.shareRecipients.sharePk, at: schema.shareRecipients.firstFetchedAt })
      .from(schema.shareRecipients)
      .where(eq(schema.shareRecipients.userId, sam.id));
    const at = Object.fromEntries(rows.map((r) => [r.pk, r.at]));
    expect(at[received.share.id]).toBeInstanceOf(Date);
    expect(at[receivedExpired.share.id]).toBeNull();
  });

  it('is rate limited, refuses cross-site navigations and needs a session', async () => {
    const sam = await createUser(t.db);
    const path = '/api/account/export';
    expect(
      (
        await handleExport(
          deps,
          req('GET', path, sam.id, undefined, { 'sec-fetch-site': 'cross-site' }),
        )
      ).status,
    ).toBe(403);
    expect((await handleExport(deps, req('GET', path, null, undefined, {}))).status).toBe(401);
    for (let i = 0; i < 5; i++) {
      expect((await handleExport(deps, req('GET', path, sam.id, undefined, {}))).status).toBe(200);
    }
    expect((await handleExport(deps, req('GET', path, sam.id, undefined, {}))).status).toBe(429);
  });
});

describe('delete account', () => {
  it('removes entries, embeddings, shares, grants, tokens and sessions, and unlinks received shares', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const g = await createGrant(t.db, sam);
    const sent = await createShare(t.db, sam, { recipients: [alex] });
    await t.db
      .update(schema.contextEntries)
      .set({ embedding: new Array(1024).fill(0.01), embeddingModel: 'test-model' })
      .where(eq(schema.contextEntries.id, sent.entry.id));
    const received = await createShare(t.db, alex, { recipients: [sam] });
    await t.db.insert(schema.sessions).values({
      id: `s-${sam.id}`,
      userId: sam.id,
      token: `tok-${sam.id}`,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await postgresRateLimiter(t.db).consume(`share:${sam.id}:hour`, {
      limit: 5,
      windowSeconds: 3600,
    });

    const res = await handleDeleteAccount(
      deps,
      req('DELETE', '/api/account', sam.id, { confirm: 'DELETE' }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().join('\n')).toContain(
      'better-auth.session_token=; Path=/; Max-Age=0',
    );

    const count = async (q: Promise<{ n: number }[]>) => (await q)[0]!.n;
    const n = sql<number>`count(*)::int`;
    expect(
      await count(t.db.select({ n }).from(schema.users).where(eq(schema.users.id, sam.id))),
    ).toBe(0);
    expect(
      await count(
        t.db
          .select({ n })
          .from(schema.contextEntries)
          .where(eq(schema.contextEntries.authorId, sam.id)),
      ),
    ).toBe(0);
    expect(
      await count(
        t.db
          .select({ n })
          .from(schema.contextEntries)
          .where(eq(schema.contextEntries.id, sent.entry.id)),
      ),
    ).toBe(0);
    expect(
      await count(t.db.select({ n }).from(schema.shares).where(eq(schema.shares.senderId, sam.id))),
    ).toBe(0);
    expect(
      await count(
        t.db.select({ n }).from(schema.oauthGrants).where(eq(schema.oauthGrants.userId, sam.id)),
      ),
    ).toBe(0);
    expect(
      await count(
        t.db
          .select({ n })
          .from(schema.oauthTokens)
          .where(eq(schema.oauthTokens.grantId, g.grant.id)),
      ),
    ).toBe(0);
    expect(
      await count(
        t.db.select({ n }).from(schema.sessions).where(eq(schema.sessions.userId, sam.id)),
      ),
    ).toBe(0);
    expect(
      await count(
        t.db
          .select({ n })
          .from(schema.rateLimits)
          .where(sql`${schema.rateLimits.key} like ${`%${sam.id}%`}`),
      ),
    ).toBe(0);
    // Alex's share to Sam stays for Alex's records, unlinked from the deleted account.
    const [row] = await t.db
      .select()
      .from(schema.shareRecipients)
      .where(eq(schema.shareRecipients.sharePk, received.share.id));
    expect(row!.userId).toBeNull();
    // Alex is untouched.
    expect(
      await count(t.db.select({ n }).from(schema.users).where(eq(schema.users.id, alex.id))),
    ).toBe(1);
  });

  it('needs the typed confirmation, a same-origin request and a session', async () => {
    const sam = await createUser(t.db);
    const call = (r: Request) => handleDeleteAccount(deps, r);
    expect((await call(req('DELETE', '/api/account', sam.id, { confirm: 'delete' }))).status).toBe(
      400,
    );
    expect((await call(req('DELETE', '/api/account', sam.id))).status).toBe(400);
    expect(
      (
        await call(
          req(
            'DELETE',
            '/api/account',
            sam.id,
            { confirm: 'DELETE' },
            { origin: 'https://evil.test' },
          ),
        )
      ).status,
    ).toBe(403);
    expect((await call(req('DELETE', '/api/account', null, { confirm: 'DELETE' }))).status).toBe(
      401,
    );
    const [still] = await t.db.select().from(schema.users).where(eq(schema.users.id, sam.id));
    expect(still).toBeDefined();
  });
});
