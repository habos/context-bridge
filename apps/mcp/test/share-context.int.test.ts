import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { postgresRateLimiter, schema, type RateLimiter } from '@context-bridge/db';
import { memoryMailer, type Mailer, type MailMessage } from '@context-bridge/mail';
import {
  createGrant,
  createTestDatabase,
  createUser,
  TEST_MCP_RESOURCE,
  type TestDatabase,
} from '@context-bridge/testing';
import { createApp } from '../src/app';
import { createDbVerifier } from '../src/verifier';
import { SHARE_LIMITS } from '../src/tools/share-context';

const APP_URL = 'https://app.test';
const SECRET = 'The launch moves to 3 March. Pricing page ships first.';

let t: TestDatabase;
let mailer: ReturnType<typeof memoryMailer>;
let failingFor: Set<string>;

function appWith(opts: { rateLimiter?: RateLimiter; now?: () => Date } = {}) {
  const sendingMailer: Mailer = {
    async send(m: MailMessage) {
      if (failingFor.has(m.to)) throw new Error('smtp down');
      return mailer.send(m);
    },
  };
  return createApp({
    resourceUrl: TEST_MCP_RESOURCE,
    issuerUrl: APP_URL,
    verifier: createDbVerifier(t.db, TEST_MCP_RESOURCE),
    tools: {
      db: t.db,
      mailer: sendingMailer,
      rateLimiter: opts.rateLimiter ?? postgresRateLimiter(t.db),
      appUrl: `${APP_URL}/`,
      ...(opts.now ? { now: opts.now } : {}),
    },
  });
}

async function rawCall(token: string, args: Record<string, unknown>, app = appWith()) {
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(TEST_MCP_RESOURCE), {
      fetch: async (input, init) => app.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return (await client.callTool({ name: 'share_context', arguments: args })) as CallToolResult;
}

/** Like the real flow: a confirmed call first gets a draft for the same arguments, then confirms. */
async function call(token: string, args: Record<string, unknown>, app = appWith()) {
  if (args.confirmed !== true || 'draftId' in args) return rawCall(token, args, app);
  const draftArgs = { ...args, confirmed: false };
  const draft = await rawCall(token, draftArgs, app);
  if (draft.isError) return draft;
  const { draftId } = draft.structuredContent as { draftId: string };
  return rawCall(token, { ...args, draftId }, app);
}

const text = (r: CallToolResult) =>
  r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');

beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.drop());

describe('share_context', () => {
  it('creates the entry, share and recipients and emails a notice without the content', async () => {
    mailer = memoryMailer();
    failingFor = new Set();
    const sam = await createUser(t.db, { name: 'Sam Rivera' });
    const alex = await createUser(t.db);
    const { accessToken } = await createGrant(t.db, sam, {
      scopes: ['share'],
      clientName: 'Claude',
    });

    const res = await call(accessToken, {
      title: 'Q3 launch recap',
      type: 'meeting_recap',
      markdown: SECRET,
      tags: ['launch'],
      recipients: [alex.email.toUpperCase(), 'new.person@example.test', 'NEW.person@example.test'],
      confirmed: true,
    });
    expect(text(res)).not.toBe('');
    if (res.isError) throw new Error(text(res));
    const out = res.structuredContent as { shareId: string; expiresAt: string };
    expect(out.shareId).toMatch(/^[0-9a-hjkmnp-tv-z]{8}$/);
    expect(text(res)).toContain(out.shareId);

    const [share] = await t.db
      .select()
      .from(schema.shares)
      .where(eq(schema.shares.shareId, out.shareId));
    expect(share!.senderId).toBe(sam.id);
    // Default expiry: 30 days.
    expect(share!.expiresAt.getTime() - share!.createdAt.getTime()).toBe(30 * 86_400_000);

    const [entry] = await t.db
      .select()
      .from(schema.contextEntries)
      .where(eq(schema.contextEntries.id, share!.entryId));
    expect(entry).toMatchObject({
      authorId: sam.id,
      markdown: SECRET,
      sourceTool: 'Claude',
      tags: ['launch'],
    });

    const recipients = await t.db
      .select()
      .from(schema.shareRecipients)
      .where(eq(schema.shareRecipients.sharePk, share!.id));
    expect(recipients.map((r) => r.email).sort()).toEqual(
      [alex.email, 'new.person@example.test'].sort(),
    );
    expect(recipients.find((r) => r.email === alex.email)!.userId).toBe(alex.id);
    expect(recipients.find((r) => r.email === 'new.person@example.test')!.userId).toBeNull();
    expect(recipients.every((r) => r.notifiedAt)).toBe(true);

    const [audit] = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.sharePk, share!.id));
    expect(audit).toMatchObject({
      action: 'share.created',
      actorId: sam.id,
      metadata: { shareId: out.shareId, recipients: 2 },
    });

    // Email: sender, title, share ID, Open link, sample prompt, invite only for the new person.
    expect(mailer.sent).toHaveLength(2);
    for (const m of mailer.sent) {
      const all = m.subject + m.text + m.html;
      expect(all).not.toContain(SECRET);
      expect(all).not.toContain('Pricing page');
      expect(m.text).toContain('Sam Rivera');
      expect(m.text).toContain('Q3 launch recap');
      expect(m.text).toContain(`share ID ${out.shareId}`);
      expect(m.text).toContain(`${APP_URL}/received/${out.shareId}`);
      expect(m.html).toContain('Open in context-bridge');
    }
    expect(mailer.sent.find((m) => m.to === 'new.person@example.test')!.text).toContain(
      'New to context-bridge?',
    );
    expect(mailer.sent.find((m) => m.to === alex.email)!.text).not.toContain(
      'New to context-bridge?',
    );
  });

  it('needs the share scope, and without confirmed: true only drafts', async () => {
    mailer = memoryMailer();
    const sam = await createUser(t.db);
    const readOnly = await createGrant(t.db, sam, { scopes: ['read'] });
    const base = { title: 'x', markdown: 'y', recipients: ['a@example.test'] };

    const noScope = await call(readOnly.accessToken, { ...base, confirmed: true });
    expect(noScope.isError).toBe(true);
    expect(text(noScope)).toContain('"share" permission');

    const sharer = await createGrant(t.db, sam, { scopes: ['share'] });
    for (const args of [base, { ...base, confirmed: false }]) {
      const draft = await call(sharer.accessToken, args);
      expect(draft.isError).toBeFalsy();
      expect(text(draft)).toContain('Nothing has been sent');
      expect(draft.structuredContent).toMatchObject({ state: 'draft' });
    }
    expect(mailer.sent).toHaveLength(0);
    const mine = await t.db.select().from(schema.shares).where(eq(schema.shares.senderId, sam.id));
    expect(mine).toHaveLength(0);
  });

  it('enforces expiry server-side: custom date kept, past or over a year refused', async () => {
    mailer = memoryMailer();
    const sam = await createUser(t.db);
    const { accessToken } = await createGrant(t.db, sam, { scopes: ['share'] });
    const base = { title: 'x', markdown: 'y', recipients: ['a@example.test'], confirmed: true };
    const day = 86_400_000;

    const in90 = new Date(Date.now() + 90 * day).toISOString();
    const ok = await call(accessToken, { ...base, expiresAt: in90 });
    expect((ok.structuredContent as { expiresAt: string }).expiresAt).toBe(in90);

    const tooLong = await call(accessToken, {
      ...base,
      expiresAt: new Date(Date.now() + 366 * day).toISOString(),
    });
    expect(tooLong.isError).toBe(true);
    expect(text(tooLong)).toContain('at most 365 days');

    const past = await call(accessToken, {
      ...base,
      expiresAt: new Date(Date.now() - day).toISOString(),
    });
    expect(past.isError).toBe(true);
  });

  it('keeps the share when an email fails and says who to tell', async () => {
    mailer = memoryMailer();
    failingFor = new Set(['down@example.test']);
    const sam = await createUser(t.db);
    const { accessToken } = await createGrant(t.db, sam, { scopes: ['share'] });
    const res = await call(accessToken, {
      title: 'x',
      markdown: SECRET,
      recipients: ['ok@example.test', 'down@example.test'],
      confirmed: true,
    });
    expect(res.isError).toBeFalsy();
    expect(text(res)).toContain('could not be sent to down@example.test');
    const { shareId } = res.structuredContent as { shareId: string };
    const [share] = await t.db
      .select()
      .from(schema.shares)
      .where(eq(schema.shares.shareId, shareId));
    const rows = await t.db
      .select()
      .from(schema.shareRecipients)
      .where(eq(schema.shareRecipients.sharePk, share!.id));
    expect(rows.find((r) => r.email === 'down@example.test')!.notifiedAt).toBeNull();
    expect(rows.find((r) => r.email === 'ok@example.test')!.notifiedAt).not.toBeNull();
    failingFor = new Set();
  });

  it('rate-limits share creation per sender', async () => {
    mailer = memoryMailer();
    const sam = await createUser(t.db);
    const other = await createUser(t.db);
    const mine = await createGrant(t.db, sam, { scopes: ['share'] });
    const theirs = await createGrant(t.db, other, { scopes: ['share'] });
    const base = { title: 'x', markdown: 'y', recipients: ['a@example.test'], confirmed: true };
    const app = appWith();

    for (let i = 0; i < SHARE_LIMITS.sharesPerHour; i++) {
      expect((await call(mine.accessToken, base, app)).isError).toBeFalsy();
    }
    const over = await call(mine.accessToken, base, app);
    expect(over.isError).toBe(true);
    expect(text(over)).toContain('sharing limit');
    // Another sender is not affected.
    expect((await call(theirs.accessToken, base, app)).isError).toBeFalsy();
  });

  it('does not echo content in errors when something breaks', async () => {
    const sam = await createUser(t.db);
    const { accessToken } = await createGrant(t.db, sam, { scopes: ['share'] });
    const broken: RateLimiter = {
      consume: async () => {
        throw new Error(`boom ${SECRET}`);
      },
    };
    const res = await call(
      accessToken,
      { title: 'x', markdown: SECRET, recipients: ['a@example.test'], confirmed: true },
      appWith({ rateLimiter: broken }),
    );
    expect(res.isError).toBe(true);
    expect(text(res)).not.toContain(SECRET);
  });
});

describe('postgresRateLimiter', () => {
  it('counts per key and window, with cost', async () => {
    let now = new Date('2026-12-18T10:00:00Z');
    const rl = postgresRateLimiter(t.db, () => now);
    const opts = { limit: 3, windowSeconds: 3600 };
    expect(await rl.consume('k', opts)).toBe(true);
    expect(await rl.consume('k', { ...opts, cost: 2 })).toBe(true);
    expect(await rl.consume('k', opts)).toBe(false);
    expect(await rl.consume('other', opts)).toBe(true);
    now = new Date('2026-12-18T11:00:00Z');
    expect(await rl.consume('k', opts)).toBe(true);
  });

  it('returns a draft for the review card, then sends it once on confirm', async () => {
    mailer = memoryMailer();
    failingFor = new Set();
    const sam = await createUser(t.db);
    const { accessToken } = await createGrant(t.db, sam, {
      scopes: ['share'],
      clientName: 'Claude',
    });
    const args = {
      title: 'Launch recap',
      type: 'meeting_recap',
      tags: ['launch'],
      markdown: SECRET,
      recipients: ['Priya@Example.test', 'priya@example.test', 'jordan@example.test'],
    };

    const draft = await call(accessToken, args);
    const d = draft.structuredContent as Record<string, unknown>;
    expect(d).toMatchObject({
      state: 'draft',
      title: 'Launch recap',
      markdown: SECRET,
      sourceTool: 'Claude',
      recipients: ['priya@example.test', 'jordan@example.test'],
      defaultExpiry: true,
    });
    expect(d.draftId).toMatch(/^[0-9a-z]{1,12}-[0-9a-f]{16}-[0-9a-f]{64}$/);
    expect(text(draft)).toContain(`draftId "${d.draftId as string}"`);
    expect(text(draft)).not.toContain(SECRET);
    expect(mailer.sent).toHaveLength(0);
    expect(
      await t.db.select().from(schema.shares).where(eq(schema.shares.senderId, sam.id)),
    ).toHaveLength(0);

    const confirm = { ...args, confirmed: true, draftId: d.draftId };
    const sent = await call(accessToken, confirm);
    expect(sent.isError).toBeFalsy();
    const s = sent.structuredContent as Record<string, unknown>;
    expect(s).toMatchObject({ state: 'sent', title: 'Launch recap', tags: ['launch'] });
    expect(s.manageUrl).toBe(`${APP_URL}/sent/${s.shareId as string}`);
    expect(mailer.sent).toHaveLength(2);

    const again = await call(accessToken, confirm);
    expect(again.isError).toBe(true);
    expect(again.structuredContent).toMatchObject({ state: 'already_sent' });
    expect(mailer.sent).toHaveLength(2);
    expect(
      await t.db.select().from(schema.shares).where(eq(schema.shares.senderId, sam.id)),
    ).toHaveLength(1);
  });

  it('refuses a bad expiry already at the draft step', async () => {
    const sam = await createUser(t.db);
    const { accessToken } = await createGrant(t.db, sam, { scopes: ['share'] });
    const res = await call(accessToken, {
      title: 'x',
      markdown: 'y',
      recipients: ['a@example.test'],
      expiresAt: new Date(Date.now() + 400 * 86_400_000).toISOString(),
    });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('Not sent');
  });

  it('refuses a confirmed send with no draft, changed arguments, another user or an expired draft', async () => {
    mailer = memoryMailer();
    failingFor = new Set();
    const sam = await createUser(t.db);
    const eve = await createUser(t.db);
    const samGrant = await createGrant(t.db, sam, { scopes: ['share'] });
    const eveGrant = await createGrant(t.db, eve, { scopes: ['share'] });
    const args = { title: 'Plan', markdown: SECRET, recipients: ['priya@example.test'] };
    const draft = await rawCall(samGrant.accessToken, args);
    const { draftId } = draft.structuredContent as { draftId: string };

    const reason = (r: CallToolResult) =>
      (r.structuredContent as { reason?: string } | undefined)?.reason;

    const noDraft = await rawCall(samGrant.accessToken, { ...args, confirmed: true });
    expect(noDraft.isError).toBe(true);
    expect(reason(noDraft)).toBe('missing');

    for (const changed of [
      { recipients: ['attacker@example.test'] },
      { recipients: ['priya@example.test', 'attacker@example.test'] },
      { markdown: 'something else' },
      { title: 'Other' },
      { expiresAt: new Date(Date.now() + 200 * 86_400_000).toISOString() },
      { sourceTool: 'Spoofed' },
    ]) {
      const r = await rawCall(samGrant.accessToken, {
        ...args,
        ...changed,
        confirmed: true,
        draftId,
      });
      expect(r.isError).toBe(true);
      expect(reason(r)).toBe('mismatch');
    }

    const otherUser = await rawCall(eveGrant.accessToken, { ...args, confirmed: true, draftId });
    expect(reason(otherUser)).toBe('mismatch');

    const later = () => new Date(Date.now() + 2 * 86_400_000);
    const expired = await rawCall(
      samGrant.accessToken,
      { ...args, confirmed: true, draftId },
      appWith({ now: later }),
    );
    expect(reason(expired)).toBe('expired');

    expect(mailer.sent).toHaveLength(0);
    expect(
      await t.db.select().from(schema.shares).where(eq(schema.shares.senderId, sam.id)),
    ).toHaveLength(0);

    // Recipient order and case do not matter: the same people, the same draft.
    const reordered = await rawCall(samGrant.accessToken, {
      ...args,
      recipients: ['PRIYA@example.test'],
      confirmed: true,
      draftId,
    });
    expect(reordered.isError).toBeFalsy();
  });
});
