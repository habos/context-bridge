import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@context-bridge/db';
import { createGrant, createShare, createUser, expiredShare, revokedShare } from './factories';
import { createTestDatabase, type TestDatabase } from './database';

/**
 * The negative access suite. Every feature that reads a share (get_context, find_shared_context,
 * list_shares, dashboard routes, downloads, export) runs it against its own reader:
 *
 *   describeShareAccess('get_context', {
 *     read: ({ db, user, shareId }) => getContext(db, user.id, { shareId }),
 *   });
 *
 * It enforces the hard rule in CLAUDE.md: a share is readable only by its recipients and sender,
 * and never after revoke or expiry. Denials must also look the same whatever the reason, so a
 * caller cannot tell a revoked share from one that never existed.
 */

export interface AccessUser {
  id: string;
  email: string;
  /** A live bearer token with every scope, for readers that go through the MCP app. */
  accessToken: string;
}

export interface ShareReadAttempt {
  db: Database;
  /** Connection string of this suite's database, for readers that start a server. */
  url: string;
  user: AccessUser;
  /** The public share ID exactly as a client would send it. */
  shareId: string;
}

/** Read one share as `user`. Return the share (anything non-null) when allowed. */
export type ShareReader = (attempt: ShareReadAttempt) => Promise<unknown>;

export type ReadOutcome = { ok: true; value: unknown } | { ok: false; error: unknown };

export interface ShareAccessOptions {
  read: ShareReader;
  /**
   * When the reader counts as having refused. Default: it threw, or returned null/undefined.
   * Override for readers that return an error result, e.g. an MCP CallToolResult with isError.
   */
  isDenied?: (outcome: ReadOutcome) => boolean;
  /**
   * What must be identical across denials. Default: the error message, or the returned value.
   * Override if a denial carries a request id or timestamp.
   */
  denialFingerprint?: (outcome: ReadOutcome) => unknown;
}

const defaultIsDenied = (o: ReadOutcome) => !o.ok || o.value == null;
const defaultFingerprint = (o: ReadOutcome) =>
  o.ok ? o.value : o.error instanceof Error ? o.error.message : o.error;

/** A valid-looking share ID (Crockford base32, 8 chars) that no share has. */
export const UNKNOWN_SHARE_ID = 'zzzz9999';

interface Scenario {
  sender: AccessUser;
  recipient: AccessUser;
  /** Signed in, but not on this share. Recipient of a different share from the same sender. */
  stranger: AccessUser;
  live: string;
  revoked: string;
  expired: string;
  /** A share sent to the stranger, to prove access does not leak across shares. */
  strangersOwn: string;
}

async function accessUser(db: Database, name: string): Promise<AccessUser> {
  const user = await createUser(db, { name });
  const { accessToken } = await createGrant(db, user);
  return { id: user.id, email: user.email, accessToken };
}

async function buildScenario(db: Database): Promise<Scenario> {
  const sender = await accessUser(db, 'Sender');
  const recipient = await accessUser(db, 'Recipient');
  const stranger = await accessUser(db, 'Stranger');
  const to = [recipient];
  const live = await createShare(db, sender, { recipients: to });
  const revoked = await revokedShare(db, sender, { recipients: to });
  const expired = await expiredShare(db, sender, { recipients: to });
  const strangersOwn = await createShare(db, sender, { recipients: [stranger] });
  return {
    sender,
    recipient,
    stranger,
    live: live.share.shareId,
    revoked: revoked.share.shareId,
    expired: expired.share.shareId,
    strangersOwn: strangersOwn.share.shareId,
  };
}

interface Harness {
  s: Scenario;
  allowed(user: AccessUser, shareId: string): Promise<void>;
  denied(user: AccessUser, shareId: string): Promise<ReadOutcome>;
  fingerprint(outcome: ReadOutcome): unknown;
}

/** Every case in the suite. Feature PRs add cases here when a new way of reading appears. */
export const SHARE_ACCESS_CASES: ReadonlyArray<{
  name: string;
  run: (h: Harness) => Promise<void>;
}> = [
  // Positive controls: without these a reader that refuses everything would pass.
  { name: 'lets a recipient read a live share', run: (h) => h.allowed(h.s.recipient, h.s.live) },
  { name: 'lets the sender read a live share', run: (h) => h.allowed(h.s.sender, h.s.live) },
  {
    name: 'refuses another signed-in user',
    run: async (h) => void (await h.denied(h.s.stranger, h.s.live)),
  },
  {
    name: 'refuses a recipient after revoke',
    run: async (h) => void (await h.denied(h.s.recipient, h.s.revoked)),
  },
  {
    name: 'refuses the sender after revoke',
    run: async (h) => void (await h.denied(h.s.sender, h.s.revoked)),
  },
  {
    name: 'refuses a recipient after expiry',
    run: async (h) => void (await h.denied(h.s.recipient, h.s.expired)),
  },
  {
    name: 'refuses the sender after expiry',
    run: async (h) => void (await h.denied(h.s.sender, h.s.expired)),
  },
  {
    name: 'refuses a share ID that does not exist',
    run: async (h) => void (await h.denied(h.s.recipient, UNKNOWN_SHARE_ID)),
  },
  {
    name: 'refuses a malformed share ID',
    run: async (h) => void (await h.denied(h.s.recipient, "x' or '1'='1")),
  },
  {
    name: "does not leak one recipient's access to another share",
    run: async (h) => {
      await h.allowed(h.s.stranger, h.s.strangersOwn);
      await h.denied(h.s.recipient, h.s.strangersOwn);
    },
  },
  {
    name: 'gives the same answer for every denial, so none reveals that a share exists',
    run: async (h) => {
      const denials = [
        await h.denied(h.s.recipient, UNKNOWN_SHARE_ID),
        await h.denied(h.s.stranger, h.s.live),
        await h.denied(h.s.recipient, h.s.revoked),
        await h.denied(h.s.recipient, h.s.expired),
      ];
      const [first, ...rest] = denials.map(h.fingerprint);
      for (const other of rest) expect(other).toEqual(first);
    },
  },
];

/** Never print share content in a failure message; its type is enough to debug. */
function describeOutcome(o: ReadOutcome): string {
  if (!o.ok) return `error ${o.error instanceof Error ? o.error.name : typeof o.error}`;
  return o.value === null ? 'null' : typeof o.value;
}

/**
 * Build the scenario rows and a harness for one reader. Most callers want `describeShareAccess`;
 * this is exported so the suite itself can be tested against a deliberately broken reader.
 */
export async function shareAccessHarness(
  t: Pick<TestDatabase, 'db' | 'url'>,
  opts: ShareAccessOptions,
): Promise<Harness> {
  const isDenied = opts.isDenied ?? defaultIsDenied;
  const s = await buildScenario(t.db);
  async function attempt(user: AccessUser, shareId: string): Promise<ReadOutcome> {
    try {
      return { ok: true, value: await opts.read({ db: t.db, url: t.url, user, shareId }) };
    } catch (error) {
      return { ok: false, error };
    }
  }
  return {
    s,
    fingerprint: opts.denialFingerprint ?? defaultFingerprint,
    async allowed(user, shareId) {
      const outcome = await attempt(user, shareId);
      expect(isDenied(outcome), `expected access, got ${describeOutcome(outcome)}`).toBe(false);
    },
    async denied(user, shareId) {
      const outcome = await attempt(user, shareId);
      expect(isDenied(outcome), 'expected the read to be refused').toBe(true);
      return outcome;
    },
  };
}

/** Register the negative access suite for one reader, on a database of its own. */
export function describeShareAccess(name: string, opts: ShareAccessOptions): void {
  describe(`${name}: share access`, () => {
    let t: TestDatabase | undefined;
    let h: Harness;
    beforeAll(async () => {
      t = await createTestDatabase();
      h = await shareAccessHarness(t, opts);
    });
    afterAll(() => t?.drop());
    for (const c of SHARE_ACCESS_CASES) it(c.name, () => c.run(h));
  });
}
