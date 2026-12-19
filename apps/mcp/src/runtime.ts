import { createDb, postgresRateLimiter } from '@context-bridge/db';
import { mailerFromEnv } from '@context-bridge/mail';
import { createApp } from './app';
import { embeddingProviderFromEnv } from './embeddings';
import { loadConfig, type McpConfig } from './config';
import { createDbVerifier } from './verifier';

/**
 * Builds the production app from environment config. Shared by every runtime entry:
 * `src/index.ts` (plain Node, used by the Docker image) and `api/index.ts` (serverless function).
 */
export function buildApp(config: McpConfig = loadConfig()) {
  const { db } = createDb(config.DATABASE_URL);
  return createApp({
    resourceUrl: config.MCP_RESOURCE_URL,
    issuerUrl: config.AUTH_ISSUER_URL,
    verifier: createDbVerifier(db, config.MCP_RESOURCE_URL),
    tools: {
      db,
      mailer: mailerFromEnv({ ...config, NODE_ENV: process.env.NODE_ENV }),
      rateLimiter: postgresRateLimiter(db),
      appUrl: config.AUTH_ISSUER_URL,
      embeddings: embeddingProviderFromEnv(config),
      ...(config.DRAFT_SECRET ? { draftSecret: config.DRAFT_SECRET } : {}),
    },
  });
}
