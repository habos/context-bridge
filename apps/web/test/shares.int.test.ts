/**
 * Dashboard share routes (issue #10) against a real Postgres: lists with counts, detail with
 * per-recipient fetched status and audit trail, expiry change, revoke, and the recipient download.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema, type Database } from '@context-bridge/db';
import {
  createEntry,
  createShare,
  createTestDatabase,
  createUser,
  expiredShare,
  revokedShare,
  type TestDatabase,
} from '@context-bridge/testing';
import { SHARE_ACCESS_CASES, shareAccessHarness } from '@context-bridge/testing/vitest';
import {
  handleChangeExpiry,
  handleDownload,
  handleListShares,
  handleRevokeShare,
  handleShareDetail,
  SHARE_NOT_FOUND_MESSAGE,
  type ShareRouteDeps,
} from '../lib/shares';

const APP = 'https://app.test';
const DAY = 86_400_000;

/** Signed-in user per request, from a test header instead of a session cookie. */
function depsFor(db: Database): ShareRouteDeps {
  return { db, appUrl: APP, getUserId: async (req) => req.headers.get('x-test-user') };
}

function get(path: string, userId: string | null) {
  return new Request(`${APP}${path}`, { headers: userId ? { 'x-test-user': userId } : {} });
}

function send(
  method: string,
  path: string,
  userId: string | null,
  body?: unknown,
  origin: string | null = APP,
) {
  const headers: Record<string, string> = {};
  if (userId) headers['x-test-user'] = userId;
  if (origin) headers.origin = origin;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`${APP}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function download(db: Database, userId: string, shareId: string) {
  const res = await handleDownload(
    depsFor(db),
    get(`/api/shares/${shareId}/download`, userId),
    shareId,
  );
  return res.status === 200 ? res.text() : null;
}

// The negative access suite for the download. Download is for received shares only, so the
// sender's positive control is replaced by an explicit refusal below.
describe('download: share access', () => {
  let t: TestDatabase;
  let h: Awaited<ReturnType<typeof shareAccessHarness>>;
  const deniedBodies: string[] = [];
  beforeAll(async () => {
    t = await createTestDatabase();
    h = await shareAccessHarness(t, {
      read: async ({ db, user, shareId }) => {
        const res = await handleDownload(
          depsFor(db),
          get(`/api/shares/${shareId}/download`, user.id),
          shareId,
        );
        if (res.status === 200) return res.text();
        const body = await res.text();
        deniedBodies.push(body);
        throw new Error(`${res.status} ${body}`);
      },
    });
  });
  afterAll(() => t?.drop());
  for (const c of SHARE_ACCESS_CASES.filter(
    (c) => c.name !== 'lets the sender read a live share',
  )) {
    it(c.name, () => c.run(h));
  }
  it('refuses the sender, with the same answer as any other refusal', async () => {
    const outcome = await h.denied(h.s.sender, h.s.live);
    const notFound = JSON.stringify({ error: 'not_found', message: SHARE_NOT_FOUND_MESSAGE });
    expect(h.fingerprint(outcome)).toBe(`404 ${notFound}`);
  });
});

let t: TestDatabase;
let deps: ShareRouteDeps;
beforeAll(async () => {
  t = await createTestDatabase();
  deps = depsFor(t.db);
});
afterAll(() => t.drop());

describe('GET /api/shares', () => {
  it('lists sent shares with counts per status filter and filters by status', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const live = await createShare(t.db, sam, { recipients: [alex] });
    await revokedShare(t.db, sam, { recipients: [alex] });
    await expiredShare(t.db, sam, { recipients: [alex] });
    await createShare(t.db, sam, {
      recipients: [alex],
      expiresAt: new Date(Date.now() + 2 * DAY),
    });
    await t.db
      .update(schema.shareRecipients)
      .set({ firstFetchedAt: new Date() })
      .where(eq(schema.shareRecipients.sharePk, live.share.id));

    const res = await handleListShares(deps, get('/api/shares?direction=sent', sam.id));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const body = await res.json();
    expect(body.counts).toEqual({
      all: 4,
      active: 2,
      fetched: 1,
      not_fetched: 3,
      expiring_soon: 1,
      expired: 1,
      revoked: 1,
    });
    expect(body.items[0]).not.toHaveProperty('markdown');
    expect(body.items[0].recipients[0].email).toBe(alex.email);

    const revoked = await (
      await handleListShares(deps, get('/api/shares?direction=sent&status=revoked', sam.id))
    ).json();
    expect(revoked.items.map((i: { status: string }) => i.status)).toEqual(['revoked']);
    expect(revoked.total).toBe(1);
  });

  it('lists received shares with only the viewer as recipient', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const other = await createUser(t.db);
    await createShare(t.db, sam, { recipients: [alex, other] });
    const body = await (
      await handleListShares(deps, get('/api/shares?direction=received', alex.id))
    ).json();
    expect(body.items).toHaveLength(1);
    expect(body.items[0].sender.email).toBe(sam.email);
    expect(body.items[0]).not.toHaveProperty('recipients');
    expect(JSON.stringify(body)).not.toContain(other.email);
  });

  it('searches titles case-insensitively, with counts for the matches only', async () => {
    const sam = await createUser(t.db);
    const launch = await createEntry(t.db, sam, { title: 'Q3 Launch recap' });
    const other = await createEntry(t.db, sam, { title: 'Hiring plan' });
    await createShare(t.db, sam, { entry: launch });
    await revokedShare(t.db, sam, { entry: other });
    const body = await (
      await handleListShares(deps, get('/api/shares?direction=sent&q=%20launch%20', sam.id))
    ).json();
    expect(body.items.map((i: { title: string }) => i.title)).toEqual(['Q3 Launch recap']);
    expect(body.counts.all).toBe(1);
    expect(body.counts.revoked).toBe(0);
    const tooLong = await handleListShares(deps, get(`/api/shares?q=${'x'.repeat(101)}`, sam.id));
    expect(tooLong.status).toBe(400);
  });

  it('names a recipient only after they have fetched, so accounts cannot be probed', async () => {
    const sam = await createUser(t.db, { name: 'Sam Rivera' });
    const priya = await createUser(t.db, { name: 'Priya Shah' });
    const jordan = await createUser(t.db, { name: 'Jordan Lee' });
    const { share } = await createShare(t.db, sam, {
      recipients: [priya, jordan, 'pat@example.test'],
    });
    const names = async () => {
      const list = await (
        await handleListShares(deps, get('/api/shares?direction=sent', sam.id))
      ).json();
      const detail = await (
        await handleShareDetail(deps, get(`/api/shares/${share.shareId}`, sam.id), share.shareId)
      ).json();
      const pick = (rs: { email: string; name: string | null }[]) =>
        Object.fromEntries(rs.map((r) => [r.email, r.name]));
      return { list: pick(list.items[0].recipients), detail: pick(detail.recipients) };
    };

    // Before any fetch: no names, even for addresses that have an account.
    const before = await names();
    for (const view of [before.list, before.detail]) {
      expect(view).toEqual({ [priya.email]: null, [jordan.email]: null, 'pat@example.test': null });
    }

    // Priya downloads it: her name appears; Jordan's still does not.
    expect(await download(t.db, priya.id, share.shareId)).not.toBeNull();
    const after = await names();
    for (const view of [after.list, after.detail]) {
      expect(view).toEqual({
        [priya.email]: 'Priya Shah',
        [jordan.email]: null,
        'pat@example.test': null,
      });
    }

    const received = await (
      await handleListShares(deps, get('/api/shares?direction=received', jordan.id))
    ).json();
    expect(received.items[0].sender.name).toBe('Sam Rivera');
  });

  it('pages with a cursor and refuses a bad one', async () => {
    const sam = await createUser(t.db);
    for (let i = 0; i < 3; i++) await createShare(t.db, sam);
    const first = await (
      await handleListShares(deps, get('/api/shares?direction=sent&limit=2', sam.id))
    ).json();
    expect(first.items).toHaveLength(2);
    const second = await (
      await handleListShares(
        deps,
        get(`/api/shares?direction=sent&limit=2&cursor=${first.nextCursor}`, sam.id),
      )
    ).json();
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    const bad = await handleListShares(deps, get('/api/shares?cursor=nope', sam.id));
    expect(bad.status).toBe(400);
  });

  it('needs a signed-in user and valid parameters', async () => {
    expect((await handleListShares(deps, get('/api/shares', null))).status).toBe(401);
    const sam = await createUser(t.db);
    expect((await handleListShares(deps, get('/api/shares?status=bogus', sam.id))).status).toBe(
      400,
    );
  });
});

describe('GET /api/shares/:shareId', () => {
  it('gives the sender every recipient with fetched status and the audit trail', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const { share } = await createShare(t.db, sam, { recipients: [alex, 'pat@example.test'] });
    await download(t.db, alex.id, share.shareId);

    const res = await handleShareDetail(
      deps,
      get(`/api/shares/${share.shareId}`, sam.id),
      share.shareId,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe('sender');
    expect(body.fetched).toBe(true);
    expect(body).not.toHaveProperty('markdown');
    const byEmail = Object.fromEntries(
      body.recipients.map((r: { email: string; fetchedAt: string | null }) => [
        r.email,
        r.fetchedAt,
      ]),
    );
    expect(byEmail[alex.email]).toEqual(expect.any(String));
    expect(byEmail['pat@example.test']).toBeNull();
    expect(body.audit.map((a: { action: string }) => a.action)).toContain('share.downloaded');
  });

  it('gives the sender size, tags, source tool and a safe audit trail', async () => {
    const sam = await createUser(t.db, { name: 'Sam Rivera' });
    const priya = await createUser(t.db, { name: 'Priya Shah' });
    const entry = await createEntry(t.db, sam, {
      title: 'Payments spec',
      type: 'spec',
      tags: ['payments'],
      sourceTool: 'Cursor',
      markdown: '# Spec\n\nLine 3 with é\n',
    });
    const { share } = await createShare(t.db, sam, { entry, recipients: [priya] });
    await t.db.insert(schema.auditEvents).values([
      {
        actorId: sam.id,
        sharePk: share.id,
        action: 'share.created',
        metadata: { shareId: share.shareId, recipients: 1, client: 'Cursor' },
      },
      {
        actorId: priya.id,
        sharePk: share.id,
        action: 'share.fetched',
        metadata: { recipientId: 'r1', client: 'ChatGPT' },
      },
    ]);
    const target = new Date(share.createdAt.getTime() + 40 * DAY).toISOString();
    await handleChangeExpiry(
      deps,
      send('PATCH', `/api/shares/${share.shareId}`, sam.id, { expiresAt: target }),
      share.shareId,
    );

    const list = await (
      await handleListShares(deps, get('/api/shares?direction=sent', sam.id))
    ).json();
    expect(list.items[0]).toMatchObject({ tags: ['payments'], sourceTool: 'Cursor', type: 'spec' });

    const body = await (
      await handleShareDetail(deps, get(`/api/shares/${share.shareId}`, sam.id), share.shareId)
    ).json();
    expect(body.size).toEqual({ bytes: Buffer.byteLength('# Spec\n\nLine 3 with é\n'), lines: 4 });
    const byAction = Object.fromEntries(
      body.audit.map((a: { action: string; details: unknown; actorName: string }) => [
        a.action,
        { details: a.details, actorName: a.actorName },
      ]),
    );
    expect(byAction['share.created']).toEqual({
      details: { client: 'Cursor' },
      actorName: 'Sam Rivera',
    });
    expect(byAction['share.fetched']).toEqual({
      details: { client: 'ChatGPT' },
      actorName: 'Priya Shah',
    });
    expect(byAction['share.expiry_changed'].details).toEqual({ expiresAt: target });
    // Ids and counts in the stored metadata never reach the response.
    expect(JSON.stringify(body.audit)).not.toMatch(/recipientId|"recipients"|r1/);
    expect(body).not.toHaveProperty('markdown');
  });

  it('shows a recipient only their own row and no audit trail, even after revoke', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const { share } = await revokedShare(t.db, sam, { recipients: [alex, 'pat@example.test'] });
    const body = await (
      await handleShareDetail(deps, get(`/api/shares/${share.shareId}`, alex.id), share.shareId)
    ).json();
    expect(body.status).toBe('revoked');
    expect(body.recipients).toEqual([
      { email: alex.email, name: null, fetchedAt: null, notifiedAt: null },
    ]);
    expect(body).not.toHaveProperty('audit');
    expect(body).not.toHaveProperty('size');
  });

  it('shows a recipient the size only while the share is live', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const detailFor = async (shareId: string) =>
      (await handleShareDetail(deps, get(`/api/shares/${shareId}`, alex.id), shareId)).json();
    const entry = await createEntry(t.db, sam, { markdown: 'one\ntwo' });
    const { share: live } = await createShare(t.db, sam, { entry, recipients: [alex] });
    const { share: expired } = await expiredShare(t.db, sam, { recipients: [alex] });
    const liveBody = await detailFor(live.shareId);
    expect(liveBody.size).toEqual({ bytes: 7, lines: 2 });
    expect(liveBody).not.toHaveProperty('audit');
    expect(await detailFor(expired.shareId)).not.toHaveProperty('size');
  });

  it('answers the same 404 for a stranger, an unknown ID and a malformed ID', async () => {
    const sam = await createUser(t.db);
    const stranger = await createUser(t.db);
    const { share } = await createShare(t.db, sam, { recipients: ['pat@example.test'] });
    const answers = await Promise.all(
      [share.shareId, 'zzzz9999', "x' or 1=1"].map(async (id) => {
        const res = await handleShareDetail(deps, get(`/api/shares/${id}`, stranger.id), id);
        return [res.status, await res.text()];
      }),
    );
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    expect(answers[0]![0]).toBe(404);
  });
});

describe('PATCH /api/shares/:shareId (expiry)', () => {
  it('lets the sender change expiry up to one year after creation, and audits it', async () => {
    const sam = await createUser(t.db);
    const { share } = await createShare(t.db, sam);
    const target = new Date(share.createdAt.getTime() + 300 * DAY).toISOString();
    const res = await handleChangeExpiry(
      deps,
      send('PATCH', `/api/shares/${share.shareId}`, sam.id, { expiresAt: target }),
      share.shareId,
    );
    expect(res.status).toBe(200);
    expect((await res.json()).expiresAt).toBe(target);
    const audit = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.sharePk, share.id));
    expect(audit.map((a) => a.action)).toContain('share.expiry_changed');

    const tooFar = new Date(share.createdAt.getTime() + 366 * DAY).toISOString();
    const far = await handleChangeExpiry(
      deps,
      send('PATCH', `/api/shares/${share.shareId}`, sam.id, { expiresAt: tooFar }),
      share.shareId,
    );
    expect(far.status).toBe(400);
    const past = await handleChangeExpiry(
      deps,
      send('PATCH', `/api/shares/${share.shareId}`, sam.id, {
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
      share.shareId,
    );
    expect(past.status).toBe(400);
  });

  it('refuses recipients, revoked or expired shares, cross-site requests and bad bodies', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const { share } = await createShare(t.db, sam, { recipients: [alex] });
    const body = { expiresAt: new Date(Date.now() + 10 * DAY).toISOString() };
    const call = (r: Request, id = share.shareId) => handleChangeExpiry(deps, r, id);

    expect((await call(send('PATCH', `/api/shares/${share.shareId}`, alex.id, body))).status).toBe(
      404,
    );
    expect(
      (await call(send('PATCH', `/api/shares/${share.shareId}`, sam.id, body, 'https://evil.test')))
        .status,
    ).toBe(403);
    expect((await call(send('PATCH', `/api/shares/${share.shareId}`, null, body))).status).toBe(
      401,
    );
    expect(
      (await call(send('PATCH', `/api/shares/${share.shareId}`, sam.id, { expiresAt: 'soon' })))
        .status,
    ).toBe(400);

    const revoked = await revokedShare(t.db, sam);
    expect((await call(send('PATCH', '/x', sam.id, body), revoked.share.shareId)).status).toBe(409);
    const expired = await expiredShare(t.db, sam);
    expect((await call(send('PATCH', '/x', sam.id, body), expired.share.shareId)).status).toBe(409);
  });
});

describe('POST /api/shares/:shareId/revoke', () => {
  it('lets only the sender revoke, then blocks the download', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const { share } = await createShare(t.db, sam, { recipients: [alex] });
    const path = `/api/shares/${share.shareId}/revoke`;

    expect((await handleRevokeShare(deps, send('POST', path, alex.id), share.shareId)).status).toBe(
      404,
    );
    expect(
      (
        await handleRevokeShare(
          deps,
          send('POST', path, sam.id, undefined, 'https://evil.test'),
          share.shareId,
        )
      ).status,
    ).toBe(403);
    expect(await download(t.db, alex.id, share.shareId)).not.toBeNull();

    const res = await handleRevokeShare(deps, send('POST', path, sam.id), share.shareId);
    expect(await res.json()).toEqual({
      shareId: share.shareId,
      revoked: true,
      alreadyRevoked: false,
    });
    const again = await handleRevokeShare(deps, send('POST', path, sam.id), share.shareId);
    expect((await again.json()).alreadyRevoked).toBe(true);
    expect(await download(t.db, alex.id, share.shareId)).toBeNull();
  });
});

describe('GET /api/shares/:shareId/download', () => {
  it('serves the markdown as an attachment and counts as fetched once', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const { share } = await createShare(t.db, sam, { recipients: [alex] });
    const res = await handleDownload(
      deps,
      get(`/api/shares/${share.shareId}/download`, alex.id),
      share.shareId,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="context-bridge-${share.shareId}.md"`,
    );
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(await res.text()).toContain('Fake context for tests.');
    await download(t.db, alex.id, share.shareId);

    const [row] = await t.db
      .select()
      .from(schema.shareRecipients)
      .where(eq(schema.shareRecipients.sharePk, share.id));
    expect(row!.firstFetchedAt).toBeInstanceOf(Date);
    const audit = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.sharePk, share.id));
    expect(audit.filter((a) => a.action === 'share.downloaded')).toHaveLength(1);
  });

  it('lets a recipient without a linked account download by verified email, and links it', async () => {
    const sam = await createUser(t.db);
    const pat = await createUser(t.db, { email: 'pat.new@example.test' });
    const { share } = await createShare(t.db, sam, { recipients: ['pat.new@example.test'] });
    expect(await download(t.db, pat.id, share.shareId)).not.toBeNull();
    const [row] = await t.db
      .select()
      .from(schema.shareRecipients)
      .where(eq(schema.shareRecipients.sharePk, share.id));
    expect(row!.userId).toBe(pat.id);
  });

  it('refuses a cross-site navigation with the usual 404 and does not count it as fetched', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const { share } = await createShare(t.db, sam, { recipients: [alex] });
    const path = `/api/shares/${share.shareId}/download`;
    const crossSite = new Request(`${APP}${path}`, {
      headers: { 'x-test-user': alex.id, 'sec-fetch-site': 'cross-site' },
    });
    const res = await handleDownload(deps, crossSite, share.shareId);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found', message: SHARE_NOT_FOUND_MESSAGE });
    const [row] = await t.db
      .select()
      .from(schema.shareRecipients)
      .where(eq(schema.shareRecipients.sharePk, share.id));
    expect(row!.firstFetchedAt).toBeNull();

    for (const site of ['same-origin', 'same-site', 'none']) {
      const ok = await handleDownload(
        deps,
        new Request(`${APP}${path}`, {
          headers: { 'x-test-user': alex.id, 'sec-fetch-site': site },
        }),
        share.shareId,
      );
      expect(ok.status).toBe(200);
    }
  });

  it('needs a signed-in user', async () => {
    const res = await handleDownload(deps, get('/api/shares/abcd2345/download', null), 'abcd2345');
    expect(res.status).toBe(401);
  });
});
