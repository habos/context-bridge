import { createHmac, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { oauthClients, oauthGrants, oauthTokens } from '../schema';
import type { Database } from './client';

/** A new opaque token. Only its hash is ever stored. */
export function newOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Lookup hash for an opaque token (access, refresh or authorization code). These are 256-bit
 * random values, not passwords, so a fast hash is right: there is nothing to brute-force. HMAC with
 * a fixed label keeps these hashes apart from any other SHA-256 use.
 */
const TOKEN_HASH_LABEL = 'context-bridge/oauth-token/v1';

export function hashToken(token: string): string {
  return createHmac('sha256', TOKEN_HASH_LABEL).update(token).digest('hex');
}

export interface VerifiedAccessToken {
  userId: string;
  clientId: string;
  /** Display name of the AI tool, used as the default source tool of a share. */
  clientName: string;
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
      clientName: oauthClients.name,
      grantId: oauthGrants.id,
      scopes: oauthGrants.scopes,
      expiresAt: oauthTokens.expiresAt,
    })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthTokens.grantId, oauthGrants.id))
    .innerJoin(oauthClients, eq(oauthGrants.clientId, oauthClients.id))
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
