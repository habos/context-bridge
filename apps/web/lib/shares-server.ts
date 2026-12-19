import 'server-only';
import type { ShareRouteDeps } from './shares';
import { getAuth } from './auth';
import { getDb } from './db';
import { env } from './env';

let deps: ShareRouteDeps | undefined;

/** The dashboard share routes wired to env, the shared pool and Better Auth sessions. */
export function getShareRoutes(): ShareRouteDeps {
  deps ??= {
    db: getDb(),
    appUrl: env().APP_URL,
    async getUserId(req) {
      const session = await getAuth().api.getSession({ headers: req.headers });
      return session?.user.id ?? null;
    },
  };
  return deps;
}
