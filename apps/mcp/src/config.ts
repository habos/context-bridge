import { z } from 'zod';

const env = z.object({
  PORT: z.coerce.number().int().default(3001),
  /** Public URL of the MCP endpoint, e.g. https://mcp.example.com/mcp. Used as the OAuth resource. */
  MCP_RESOURCE_URL: z.url(),
  /** OAuth issuer: the web app, which hosts the authorization server and Google sign-in. */
  AUTH_ISSUER_URL: z.url(),
  DATABASE_URL: z.string().min(1),
});

export type McpConfig = z.infer<typeof env>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): McpConfig {
  return env.parse(source);
}
