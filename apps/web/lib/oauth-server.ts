import 'server-only';
import { postgresRateLimiter } from '@context-bridge/db';
import { fetchClientMetadataDocument, oauthConfig, type OAuthDeps } from './oauth';
import { getAuth } from './auth';
import { getDb } from './db';
import { env } from './env';

let deps: OAuthDeps | undefined;

/** The OAuth core wired to env, the shared database pool and Better Auth sessions. */
export function getOAuth(): OAuthDeps {
  if (!deps) {
    const e = env();
    deps = {
      db: getDb(),
      config: oauthConfig(e.APP_URL, e.MCP_RESOURCE_URL, e.CLIENT_IP_HEADER),
      async getUserId(req) {
        const session = await getAuth().api.getSession({ headers: req.headers });
        return session?.user.id ?? null;
      },
      fetchClientMetadata: fetchClientMetadataDocument,
      rateLimiter: postgresRateLimiter(getDb()),
    };
  }
  return deps;
}
