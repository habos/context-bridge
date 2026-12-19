import 'server-only';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  /** Public URL of this web app. Also the OAuth issuer for MCP clients. */
  APP_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  /** Public URL of the MCP endpoint. Access tokens are issued only for this resource (RFC 8707). */
  MCP_RESOURCE_URL: z.url(),
  /** Header the host's proxy sets to the caller's IP, for per-IP rate limits on /oauth/*. */
  CLIENT_IP_HEADER: z.string().min(1).default('x-forwarded-for'),
});

let cached: z.infer<typeof schema> | undefined;

/** Read lazily so `next build` works without runtime secrets. */
export function env() {
  cached ??= schema.parse(process.env);
  return cached;
}
