import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { oauthGrants, oauthTokens } from '../schema';
import type { Database } from './client';

/** A new opaque token. Only its hash is ever stored. */
export function newOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface VerifiedAccessToken {
  userId: string;
  clientId: string;
  grantId: string;
  scopes: string[];
  expiresAt: Date;
}

/**
 * Look up a live access token for this resource: not expired, not revoked, grant not revoked.
 * Returns null for anything else, without saying why.
 */
export async function verifyAccessToken(
  db: Database,
  token: string,
  resource: string,
  now = new Date(),
): Promise<VerifiedAccessToken | null> {
  const [row] = await db
    .select({
      userId: oauthGrants.userId,
      clientId: oauthGrants.clientId,
      grantId: oauthGrants.id,
      scopes: oauthGrants.scopes,
      expiresAt: oauthTokens.expiresAt,
    })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthTokens.grantId, oauthGrants.id))
    .where(
      and(
        eq(oauthTokens.tokenHash, hashToken(token)),
        eq(oauthTokens.kind, 'access'),
        eq(oauthTokens.resource, resource),
        gt(oauthTokens.expiresAt, now),
        isNull(oauthTokens.revokedAt),
        isNull(oauthGrants.revokedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}
