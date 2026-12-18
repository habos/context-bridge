import { randomUUID } from 'node:crypto';
import { hashToken, newOpaqueToken, schema, type Database } from '@context-bridge/db';
import { newShareId, resolveExpiry, type Scope, SCOPES } from '@context-bridge/shared';

/**
 * Factories for integration tests. Each one inserts real rows with sensible defaults and returns
 * them, so a test only spells out what it cares about. Content is obviously fake on purpose.
 */

type User = typeof schema.users.$inferSelect;
type Entry = typeof schema.contextEntries.$inferSelect;
type Share = typeof schema.shares.$inferSelect;
type Recipient = typeof schema.shareRecipients.$inferSelect;
type Grant = typeof schema.oauthGrants.$inferSelect;

const DAY_MS = 24 * 60 * 60 * 1000;
let seq = 0;
const next = () => `${++seq}-${randomUUID().slice(0, 8)}`;

export async function createUser(
  db: Database,
  overrides: Partial<typeof schema.users.$inferInsert> = {},
): Promise<User> {
  const n = next();
  const [user] = await db
    .insert(schema.users)
    .values({
      id: `user-${n}`,
      name: `Test User ${n}`,
      email: `user-${n}@example.test`,
      emailVerified: true,
      ...overrides,
    })
    .returning();
  return user!;
}

export async function createEntry(
  db: Database,
  author: Pick<User, 'id'>,
  overrides: Partial<typeof schema.contextEntries.$inferInsert> = {},
): Promise<Entry> {
  const [entry] = await db
    .insert(schema.contextEntries)
    .values({
      authorId: author.id,
      type: 'note',
      title: `Test entry ${next()}`,
      markdown: '# Test entry\n\nFake context for tests.',
      ...overrides,
    })
    .returning();
  return entry!;
}

export interface CreateShareOptions {
  /** Defaults to a new entry by the sender. */
  entry?: Pick<Entry, 'id'>;
  /** Users (linked by id and email) or bare emails (recipient without an account yet). */
  recipients?: Array<Pick<User, 'id' | 'email'> | string>;
  createdAt?: Date;
  /** Defaults to the product default (30 days after createdAt). */
  expiresAt?: Date;
  revokedAt?: Date | null;
  shareId?: string;
}

export interface CreatedShare {
  share: Share;
  entry: Pick<Entry, 'id'>;
  recipients: Recipient[];
}

export async function createShare(
  db: Database,
  sender: Pick<User, 'id'>,
  opts: CreateShareOptions = {},
): Promise<CreatedShare> {
  const createdAt = opts.createdAt ?? new Date();
  const entry = opts.entry ?? (await createEntry(db, sender));
  const [share] = await db
    .insert(schema.shares)
    .values({
      shareId: opts.shareId ?? newShareId(),
      entryId: entry.id,
      senderId: sender.id,
      createdAt,
      expiresAt: opts.expiresAt ?? resolveExpiry(createdAt),
      revokedAt: opts.revokedAt ?? null,
    })
    .returning();
  const rows = (opts.recipients ?? []).map((r) =>
    typeof r === 'string'
      ? { sharePk: share!.id, email: r.toLowerCase(), userId: null }
      : { sharePk: share!.id, email: r.email.toLowerCase(), userId: r.id },
  );
  const recipients = rows.length
    ? await db.insert(schema.shareRecipients).values(rows).returning()
    : [];
  return { share: share!, entry, recipients };
}

/** A share that has already expired: created 31 days ago with the default 30-day expiry. */
export function expiredShare(
  db: Database,
  sender: Pick<User, 'id'>,
  opts: Omit<CreateShareOptions, 'createdAt' | 'expiresAt'> = {},
) {
  const createdAt = new Date(Date.now() - 31 * DAY_MS);
  return createShare(db, sender, { ...opts, createdAt, expiresAt: resolveExpiry(createdAt) });
}

/** A live share the sender has revoked. */
export function revokedShare(
  db: Database,
  sender: Pick<User, 'id'>,
  opts: Omit<CreateShareOptions, 'revokedAt'> = {},
) {
  return createShare(db, sender, { ...opts, revokedAt: new Date() });
}

export interface CreateGrantOptions {
  scopes?: Scope[];
  clientName?: string;
  /** The MCP resource the tokens are bound to. */
  resource?: string;
  /** Access token lifetime from now; negative for an already expired token. */
  accessTtlMs?: number;
  grantRevokedAt?: Date | null;
  tokenRevokedAt?: Date | null;
}

export interface CreatedGrant {
  grant: Grant;
  clientId: string;
  /** The raw bearer token. Only its hash is in the database, as in production. */
  accessToken: string;
  refreshToken: string;
  resource: string;
}

export const TEST_MCP_RESOURCE = 'http://localhost:3001/mcp';

/** A connected AI tool for a user: client, grant, and a live access plus refresh token. */
export async function createGrant(
  db: Database,
  user: Pick<User, 'id'>,
  opts: CreateGrantOptions = {},
): Promise<CreatedGrant> {
  const resource = opts.resource ?? TEST_MCP_RESOURCE;
  const [client] = await db
    .insert(schema.oauthClients)
    .values({
      id: `client-${next()}`,
      name: opts.clientName ?? 'Test AI tool',
      redirectUris: ['http://localhost:6274/oauth/callback'],
    })
    .returning();
  const [grant] = await db
    .insert(schema.oauthGrants)
    .values({
      userId: user.id,
      clientId: client!.id,
      scopes: opts.scopes ?? [...SCOPES],
      revokedAt: opts.grantRevokedAt ?? null,
    })
    .returning();
  const accessToken = newOpaqueToken();
  const refreshToken = newOpaqueToken();
  const now = Date.now();
  await db.insert(schema.oauthTokens).values([
    {
      grantId: grant!.id,
      kind: 'access',
      tokenHash: hashToken(accessToken),
      resource,
      expiresAt: new Date(now + (opts.accessTtlMs ?? 60 * 60 * 1000)),
      revokedAt: opts.tokenRevokedAt ?? null,
    },
    {
      grantId: grant!.id,
      kind: 'refresh',
      tokenHash: hashToken(refreshToken),
      resource,
      expiresAt: new Date(now + 30 * DAY_MS),
    },
  ]);
  return { grant: grant!, clientId: client!.id, accessToken, refreshToken, resource };
}
