import { serve } from '@hono/node-server';
import { log } from '@context-bridge/shared';
import { loadConfig } from './config';
import { buildApp } from './runtime';

const config = loadConfig();
const app = buildApp(config);

serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => log.info('mcp.listening', { port }));
