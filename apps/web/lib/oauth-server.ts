import 'server-only';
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
      config: oauthConfig(e.APP_URL, e.MCP_RESOURCE_URL),
      async getUserId(req) {
        const session = await getAuth().api.getSession({ headers: req.headers });
        return session?.user.id ?? null;
      },
      fetchClientMetadata: fetchClientMetadataDocument,
    };
  }
  return deps;
}
