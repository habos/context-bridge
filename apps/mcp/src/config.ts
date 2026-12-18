import { z } from 'zod';

const env = z.object({
  PORT: z.coerce.number().int().default(3001),
  /** Public URL of the MCP endpoint, e.g. https://mcp.example.com/mcp. Used as the OAuth resource. */
  MCP_RESOURCE_URL: z.url(),
  /** OAuth issuer: the web app, which hosts the authorization server and Google sign-in. */
  AUTH_ISSUER_URL: z.url(),
  DATABASE_URL: z.string().min(1),
  /** SMTP connection URL for recipient notices. Unset: notices are skipped (development only). */
  SMTP_URL: z.string().optional(),
  /** From address of notices, e.g. "context-bridge <no-reply@example.com>". */
  MAIL_FROM: z.string().optional(),
});

export type McpConfig = z.infer<typeof env>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): McpConfig {
  return env.parse(source);
}
