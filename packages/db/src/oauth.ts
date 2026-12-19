/**
 * Data access for the OAuth 2.1 authorization server (apps/web/lib/oauth).
 * Codes and tokens are opaque random strings; only their SHA-256 hashes are stored.
 */
import { and, eq, isNull, like, lt, notExists, sql } from 'drizzle-orm';
import { auditEvents, oauthClients, oauthCodes, oauthGrants, oauthTokens } from '../schema';
import type { Database } from './client';
import { hashToken, newOpaqueToken } from './tokens';

export interface OAuthClientRecord {
  id: string;
  name: string;
  redirectUris: string[];
}

export interface TokenLifetimes {
  accessTokenSeconds: number;
  refreshTokenSeconds: number;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scopes: string[];
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Executor = Database | Tx;

export async function getOAuthClient(db: Database, id: string): Promise<OAuthClientRecord | null> {
  const [row] = await db
    .select({
      id: oauthClients.id,
      name: oauthClients.name,
      redirectUris: oauthClients.redirectUris,
    })
    .from(oauthClients)
    .where(eq(oauthClients.id, id))
    .limit(1);
  return row ?? null;
}

export async function insertOAuthClient(db: Database, client: OAuthClientRecord): Promise<void> {
  await db.insert(oauthClients).values(client);
}

/** Insert or refresh a client whose metadata we fetched (Client ID Metadata Document). */
export async function upsertOAuthClient(db: Database, client: OAuthClientRecord): Promise<void> {
  await db
    .insert(oauthClients)
    .values(client)
    .onConflictDoUpdate({
      target: oauthClients.id,
      set: { name: client.name, redirectUris: client.redirectUris },
    });
}

/**
 * Record the user's consent. One live grant per user and client: a second consent replaces the
 * scopes of the live grant (and so of its tokens, which read scopes from the grant).
 */
export async function upsertGrant(
  db: Database,
  input: { userId: string; clientId: string; scopes: string[] },
): Promise<{ grantId: string; created: boolean }> {
  return db.transaction(async (tx) => {
    const [live] = await tx
      .select({ id: oauthGrants.id })
      .from(oauthGrants)
      .where(
        and(
          eq(oauthGrants.userId, input.userId),
          eq(oauthGrants.clientId, input.clientId),
          isNull(oauthGrants.revokedAt),
        ),
      )
      .limit(1)
      .for('update');

    if (live) {
      await tx.update(oauthGrants).set({ scopes: input.scopes }).where(eq(oauthGrants.id, live.id));
      await tx.insert(auditEvents).values({
        actorId: input.userId,
        action: 'grant.scopes_changed',
        metadata: { grantId: live.id, clientId: input.clientId, scopes: input.scopes.join(' ') },
      });
      return { grantId: live.id, created: false };
    }

    const [grant] = await tx.insert(oauthGrants).values(input).returning({ id: oauthGrants.id });
    await tx.insert(auditEvents).values({
      actorId: input.userId,
      action: 'grant.created',
      metadata: { grantId: grant!.id, clientId: input.clientId, scopes: input.scopes.join(' ') },
    });
    return { grantId: grant!.id, created: true };
  });
}

export async function createAuthorizationCode(
  db: Database,
  input: {
    grantId: string;
    codeChallenge: string;
    redirectUri: string;
    resource: string;
    ttlSeconds: number;
  },
  now = new Date(),
): Promise<string> {
  const code = newOpaqueToken();
  await db.insert(oauthCodes).values({
    codeHash: hashToken(code),
    grantId: input.grantId,
    codeChallenge: input.codeChallenge,
    redirectUri: input.redirectUri,
    resource: input.resource,
    expiresAt: new Date(now.getTime() + input.ttlSeconds * 1000),
  });
  return code;
}

export interface ConsumedCode {
  grantId: string;
  clientId: string;
  userId: string;
  codeChallenge: string;
  redirectUri: string;
  resource: string;
  expiresAt: Date;
  grantRevoked: boolean;
}

/**
 * Mark a code used, exactly once. A second use of the same code revokes every token of its
 * grant (OAuth 2.1 section 4.1.3) and returns 'reused'.
 */
export async function consumeAuthorizationCode(
  db: Database,
  code: string,
  now = new Date(),
): Promise<ConsumedCode | 'reused' | null> {
  const codeHash = hashToken(code);
  const [row] = await db
    .update(oauthCodes)
    .set({ consumedAt: now })
    .where(and(eq(oauthCodes.codeHash, codeHash), isNull(oauthCodes.consumedAt)))
    .returning();

  if (!row) {
    const [used] = await db
      .select({ grantId: oauthCodes.grantId })
      .from(oauthCodes)
      .where(eq(oauthCodes.codeHash, codeHash))
      .limit(1);
    if (!used) return null;
    await revokeGrantTokens(db, used.grantId, now);
    return 'reused';
  }

  const [grant] = await db
    .select({
      clientId: oauthGrants.clientId,
      userId: oauthGrants.userId,
      revokedAt: oauthGrants.revokedAt,
    })
    .from(oauthGrants)
    .where(eq(oauthGrants.id, row.grantId))
    .limit(1);
  if (!grant) return null;

  return {
    grantId: row.grantId,
    clientId: grant.clientId,
    userId: grant.userId,
    codeChallenge: row.codeChallenge,
    redirectUri: row.redirectUri,
    resource: row.resource,
    expiresAt: row.expiresAt,
    grantRevoked: grant.revokedAt !== null,
  };
}

async function insertTokenPair(
  tx: Executor,
  grantId: string,
  resource: string,
  lifetimes: TokenLifetimes,
  now: Date,
): Promise<{ accessToken: string; refreshToken: string; refreshId: string }> {
  const accessToken = newOpaqueToken();
  const refreshToken = newOpaqueToken();
  const rows = await tx
    .insert(oauthTokens)
    .values([
      {
        grantId,
        kind: 'access',
        tokenHash: hashToken(accessToken),
        resource,
        expiresAt: new Date(now.getTime() + lifetimes.accessTokenSeconds * 1000),
      },
      {
        grantId,
        kind: 'refresh',
        tokenHash: hashToken(refreshToken),
        resource,
        expiresAt: new Date(now.getTime() + lifetimes.refreshTokenSeconds * 1000),
      },
    ])
    .returning({ id: oauthTokens.id, kind: oauthTokens.kind });
  const refreshId = rows.find((r) => r.kind === 'refresh')!.id;
  return { accessToken, refreshToken, refreshId };
}

async function grantScopes(tx: Executor, grantId: string): Promise<string[]> {
  const [g] = await tx
    .select({ scopes: oauthGrants.scopes })
    .from(oauthGrants)
    .where(eq(oauthGrants.id, grantId))
    .limit(1);
  return g?.scopes ?? [];
}

/** Issue a new access and refresh token for a grant (after a code exchange). */
export async function issueTokens(
  db: Database,
  grantId: string,
  resource: string,
  lifetimes: TokenLifetimes,
  now = new Date(),
): Promise<IssuedTokens> {
  return db.transaction(async (tx) => {
    const pair = await insertTokenPair(tx, grantId, resource, lifetimes, now);
    await tx.update(oauthGrants).set({ lastUsedAt: now }).where(eq(oauthGrants.id, grantId));
    return {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresIn: lifetimes.accessTokenSeconds,
      scopes: await grantScopes(tx, grantId),
    };
  });
}

export type RefreshResult =
  { ok: true; tokens: IssuedTokens } | { ok: false; reason: 'invalid' | 'reused' };

/**
 * Rotate a refresh token. The old one stops working at once. Presenting a refresh token that was
 * already rotated or revoked revokes every token of the grant, so a stolen token dies with the
 * legitimate one.
 */
export async function rotateRefreshToken(
  db: Database,
  input: { refreshToken: string; clientId: string; resource?: string },
  lifetimes: TokenLifetimes,
  now = new Date(),
): Promise<RefreshResult> {
  const reuseGrant = await db.transaction(async (tx): Promise<RefreshResult | string> => {
    const [row] = await tx
      .select({
        id: oauthTokens.id,
        kind: oauthTokens.kind,
        grantId: oauthTokens.grantId,
        resource: oauthTokens.resource,
        expiresAt: oauthTokens.expiresAt,
        revokedAt: oauthTokens.revokedAt,
        replacedBy: oauthTokens.replacedBy,
        clientId: oauthGrants.clientId,
        grantRevokedAt: oauthGrants.revokedAt,
      })
      .from(oauthTokens)
      .innerJoin(oauthGrants, eq(oauthTokens.grantId, oauthGrants.id))
      .where(eq(oauthTokens.tokenHash, hashToken(input.refreshToken)))
      .limit(1)
      .for('update', { of: oauthTokens });

    if (!row || row.kind !== 'refresh' || row.clientId !== input.clientId) {
      return { ok: false, reason: 'invalid' };
    }
    if (row.grantRevokedAt) return { ok: false, reason: 'invalid' };
    // Reuse of a rotated or revoked token: handled outside this transaction so the revoke commits.
    if (row.revokedAt || row.replacedBy) return row.grantId;
    if (row.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: 'invalid' };
    if (input.resource !== undefined && input.resource !== row.resource) {
      return { ok: false, reason: 'invalid' };
    }

    const pair = await insertTokenPair(tx, row.grantId, row.resource, lifetimes, now);
    await tx
      .update(oauthTokens)
      .set({ revokedAt: now, replacedBy: pair.refreshId })
      .where(eq(oauthTokens.id, row.id));
    await tx.update(oauthGrants).set({ lastUsedAt: now }).where(eq(oauthGrants.id, row.grantId));
    return {
      ok: true,
      tokens: {
        accessToken: pair.accessToken,
        refreshToken: pair.refreshToken,
        expiresIn: lifetimes.accessTokenSeconds,
        scopes: await grantScopes(tx, row.grantId),
      },
    };
  });

  if (typeof reuseGrant === 'string') {
    await revokeGrantTokens(db, reuseGrant, now);
    return { ok: false, reason: 'reused' };
  }
  return reuseGrant;
}

/** Revoke every live access and refresh token of a grant. The grant itself stays. */
export async function revokeGrantTokens(db: Executor, grantId: string, now = new Date()) {
  await db
    .update(oauthTokens)
    .set({ revokedAt: now })
    .where(and(eq(oauthTokens.grantId, grantId), isNull(oauthTokens.revokedAt)));
}

/**
 * RFC 7009 revocation. A refresh token takes the grant's other tokens with it; an access token is
 * revoked alone. Tokens of other clients are left alone, silently.
 */
export async function revokeToken(
  db: Database,
  input: { token: string; clientId: string },
  now = new Date(),
): Promise<void> {
  const [row] = await db
    .select({
      id: oauthTokens.id,
      kind: oauthTokens.kind,
      grantId: oauthTokens.grantId,
      clientId: oauthGrants.clientId,
    })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthTokens.grantId, oauthGrants.id))
    .where(eq(oauthTokens.tokenHash, hashToken(input.token)))
    .limit(1);
  if (!row || row.clientId !== input.clientId) return;
  if (row.kind === 'refresh') {
    await revokeGrantTokens(db, row.grantId, now);
  } else {
    await db
      .update(oauthTokens)
      .set({ revokedAt: sql`coalesce(${oauthTokens.revokedAt}, ${now})` })
      .where(eq(oauthTokens.id, row.id));
  }
}

/**
 * Delete dynamically registered clients that no user ever connected, once they are `olderThan`.
 * Registration is open to anyone, so this keeps abandoned or junk registrations from piling up.
 * Clients with any grant (live or revoked) are kept; metadata-document clients are only stored
 * at consent, so they always have one.
 */
export async function deleteUnusedDynamicClients(db: Database, olderThan: Date): Promise<number> {
  const rows = await db
    .delete(oauthClients)
    .where(
      and(
        like(oauthClients.id, 'dcr\\_%'),
        lt(oauthClients.createdAt, olderThan),
        notExists(
          db
            .select({ one: sql`1` })
            .from(oauthGrants)
            .where(eq(oauthGrants.clientId, oauthClients.id)),
        ),
      ),
    )
    .returning({ id: oauthClients.id });
  return rows.length;
}
