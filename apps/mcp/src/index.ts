import { serve } from '@hono/node-server';
import { createDb } from '@context-bridge/db';
import { log } from '@context-bridge/shared';
import { createApp } from './app';
import { loadConfig } from './config';
import { createDbVerifier } from './verifier';

const config = loadConfig();
const { db } = createDb(config.DATABASE_URL);

const app = createApp({
  resourceUrl: config.MCP_RESOURCE_URL,
  issuerUrl: config.AUTH_ISSUER_URL,
  verifier: createDbVerifier(db, config.MCP_RESOURCE_URL),
});

serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => log.info('mcp.listening', { port }));
