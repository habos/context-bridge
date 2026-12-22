import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { SIGN_IN_PATH } from './oauth/config';
import { getAuth } from './auth';
import { safeCallbackPath } from './navigation/callback';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

/** The signed-in user for this request, or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  return { id: session.user.id, name: session.user.name, email: session.user.email };
});

/** The signed-in user, or a redirect to sign-in that comes back to the requested page. */
export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (user) return user;
  const back = safeCallbackPath((await headers()).get('x-request-path'));
  redirect(back === '/' ? SIGN_IN_PATH : `${SIGN_IN_PATH}?callbackURL=${encodeURIComponent(back)}`);
}
