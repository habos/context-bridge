import { verifyAccessToken, type Database } from '@context-bridge/db';
import type { TokenVerifier } from './auth';

/** Resolves bearer tokens issued by the web app's authorization server, for this resource only. */
export function createDbVerifier(db: Database, resourceUrl: string): TokenVerifier {
  const resource = new URL(resourceUrl);
  return {
    async verify(token) {
      const t = await verifyAccessToken(db, token, resourceUrl);
      if (!t) return null;
      return {
        token,
        clientId: t.clientId,
        scopes: t.scopes,
        expiresAt: Math.floor(t.expiresAt.getTime() / 1000),
        resource,
        extra: { userId: t.userId, grantId: t.grantId, clientName: t.clientName },
      };
    },
  };
}
