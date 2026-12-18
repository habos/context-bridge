import { Hono } from 'hono';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { log } from '@context-bridge/shared';
import { metadataUrlFor, protectedResourceMetadata, type TokenVerifier } from './auth';
import { createMcpServer } from './server';
import type { ToolDeps } from './tools/deps';

export interface AppOptions {
  resourceUrl: string;
  issuerUrl: string;
  verifier: TokenVerifier;
  tools: ToolDeps;
}

/** Web-standard (Request -> Response) app, so it runs on Node, serverless functions or any container. */
export function createApp({ resourceUrl, issuerUrl, verifier, tools }: AppOptions) {
  const app = new Hono();
  const resourcePath = new URL(resourceUrl).pathname;
  const metadataPath = new URL(metadataUrlFor(resourceUrl)).pathname;
  const metadata = protectedResourceMetadata(resourceUrl, issuerUrl);

  app.get('/healthz', (c) => c.json({ ok: true }));
  app.get(metadataPath, (c) => c.json(metadata));
  if (metadataPath !== '/.well-known/oauth-protected-resource') {
    app.get('/.well-known/oauth-protected-resource', (c) => c.json(metadata));
  }

  app.all(resourcePath, async (c) => {
    const header = c.req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const authInfo = token ? await verifier.verify(token) : null;
    if (!authInfo) {
      c.header(
        'WWW-Authenticate',
        `Bearer resource_metadata="${metadataUrlFor(resourceUrl)}"` +
          (token ? ', error="invalid_token"' : ''),
      );
      return c.json({ error: 'unauthorized' }, 401);
    }

    const server = createMcpServer(tools);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(c.req.raw, { authInfo });
    } catch (err) {
      log.error('mcp.request_failed', { name: err instanceof Error ? err.name : 'unknown' });
      return c.json({ error: 'internal_error' }, 500);
    }
  });

  return app;
}
