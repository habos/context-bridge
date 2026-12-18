import { createDb, verifyAccessToken } from '@context-bridge/db';
import { createApp } from './app';
import { loadConfig, type McpConfig } from './config';

/**
 * Builds the production app from environment config. Shared by every runtime entry:
 * `src/index.ts` (plain Node, used by the Docker image) and `api/index.ts` (serverless function).
 */
export function buildApp(config: McpConfig = loadConfig()) {
  const { db } = createDb(config.DATABASE_URL);
  return createApp({
    resourceUrl: config.MCP_RESOURCE_URL,
    issuerUrl: config.AUTH_ISSUER_URL,
    verifier: {
      async verify(token) {
        const t = await verifyAccessToken(db, token, config.MCP_RESOURCE_URL);
        if (!t) return null;
        return {
          token,
          clientId: t.clientId,
          scopes: t.scopes,
          expiresAt: Math.floor(t.expiresAt.getTime() / 1000),
          resource: new URL(config.MCP_RESOURCE_URL),
          extra: { userId: t.userId, grantId: t.grantId },
        };
      },
    },
  });
}
