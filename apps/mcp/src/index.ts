import { serve } from '@hono/node-server';
import { createDb, verifyAccessToken } from '@context-bridge/db';
import { log } from '@context-bridge/shared';
import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const { db } = createDb(config.DATABASE_URL);

const app = createApp({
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

serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => log.info('mcp.listening', { port }));
