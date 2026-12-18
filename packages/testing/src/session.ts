import { createHmac, randomBytes } from 'node:crypto';
import { schema, type Database } from '@context-bridge/db';

/**
 * Mocked Google sign-in. Instead of driving Google's consent page, tests insert the rows Better
 * Auth writes after a Google callback (a `google` account and a session) and hand the browser the
 * same signed session cookie Better Auth would set. The real app then reads that session through
 * its normal code path, so everything after sign-in is exercised for real.
 */

/** Better Auth's session cookie name on http. Over https it is prefixed with `__Secure-`. */
export const SESSION_COOKIE = 'better-auth.session_token';

/** Better Auth (better-call) cookie signing: `${value}.${base64 HMAC-SHA256}`, URI-encoded. */
export function signCookieValue(value: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(value).digest('base64');
  return encodeURIComponent(`${value}.${signature}`);
}

export interface SignedInSession {
  token: string;
  cookieName: string;
  /** Already signed and encoded: set it as the cookie value verbatim. */
  cookieValue: string;
  expiresAt: Date;
}

export async function createSession(
  db: Database,
  user: { id: string },
  secret: string,
  opts: { ttlMs?: number; googleSub?: string } = {},
): Promise<SignedInSession> {
  const token = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + (opts.ttlMs ?? 7 * 24 * 60 * 60 * 1000));
  await db
    .insert(schema.accounts)
    .values({
      id: randomBytes(12).toString('hex'),
      userId: user.id,
      providerId: 'google',
      accountId: opts.googleSub ?? `google-${user.id}`,
      scope: 'openid email profile',
    })
    .onConflictDoNothing();
  await db.insert(schema.sessions).values({
    id: randomBytes(12).toString('hex'),
    userId: user.id,
    token,
    expiresAt,
    userAgent: 'context-bridge tests',
  });
  return {
    token,
    cookieName: SESSION_COOKIE,
    cookieValue: signCookieValue(token, secret),
    expiresAt,
  };
}
