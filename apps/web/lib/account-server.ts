import 'server-only';
import { postgresRateLimiter } from '@context-bridge/db';
import type { AccountRouteDeps } from './account';
import { getAuth } from './auth';
import { getDb } from './db';
import { env } from './env';

let deps: AccountRouteDeps | undefined;

/** Account routes wired to env, the shared pool, Postgres rate limits and Better Auth sessions. */
export function getAccountRoutes(): AccountRouteDeps {
  deps ??= {
    db: getDb(),
    rateLimiter: postgresRateLimiter(getDb()),
    appUrl: env().APP_URL,
    async getUserId(req) {
      const session = await getAuth().api.getSession({ headers: req.headers });
      return session?.user.id ?? null;
    },
  };
  return deps;
}
